import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { assertExamManageable } from "@/services/exams.service";
import { logAudit } from "@/services/audit.service";
import { detectDuplicates, type BulkPreviewResult, type ParsedBulkRow } from "@/lib/bulk-questions";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { bulkImportRequestSchema } from "@/lib/validation";

type BulkInput = z.infer<typeof bulkImportRequestSchema>;
const json = (v: unknown) => (v ?? Prisma.JsonNull) as Prisma.InputJsonValue;

async function existingPrompts(examId: string | undefined, actor: AuthUser) {
  const out: Array<{ source: string; prompt: string }> = [];
  if (examId) {
    const questions = await prisma.question.findMany({ where: { examId }, select: { prompt: true } });
    out.push(...questions.map((q) => ({ source: "Current Exam", prompt: q.prompt })));
  }
  const bank = await prisma.questionBankItem.findMany({
    where: actor.role === "FACULTY" ? { ownerId: actor.id } : {},
    select: { prompt: true },
  });
  out.push(...bank.map((q) => ({ source: "Question Bank", prompt: q.prompt })));
  return out;
}

export async function previewBulkImport(
  rows: Array<Omit<ParsedBulkRow, "warnings" | "errors"> & { warnings?: string[]; errors?: string[] }>,
  examId: string | undefined,
  actor: AuthUser
): Promise<BulkPreviewResult> {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot import questions");
  if (examId) await assertExamManageable(examId, actor);
  const normalized: ParsedBulkRow[] = rows.map((r) => ({ ...r, warnings: r.warnings ?? [], errors: r.errors ?? [] }));
  return detectDuplicates(normalized, await existingPrompts(examId, actor));
}

interface CommitResult {
  importedCount: number;
  skippedCount: number;
  duplicateCount: number;
  errors: Array<{ row: number; rowNumber: number; field?: string; message: string; error: string }>;
}

function resolveRows(input: BulkInput, existing: Array<{ source: string; prompt: string }>): {
  toInsert: ParsedBulkRow[];
  skippedCount: number;
  duplicateCount: number;
  errors: Array<{ row: number; rowNumber: number; field?: string; message: string; error: string }>;
} {
  const normalizedRows: ParsedBulkRow[] = input.rows.map((r) => ({ ...r, warnings: [], errors: [] }));
  const preview = detectDuplicates(normalizedRows, existing);
  const errors: CommitResult["errors"] = [];
  const toInsert: ParsedBulkRow[] = [];
  let skippedCount = 0;
  let duplicateCount = 0;

  for (const row of preview.previews) {
    const rowNo = row.rowNumber ?? 0;
    if (row.errors.length > 0) {
      const msg = row.errors.join("; ");
      errors.push({ row: rowNo, rowNumber: rowNo, field: row.fieldErrors?.[0]?.field ?? "row", message: msg, error: msg });
      if (input.mode === "strict") throw new HttpError(400, `Row ${rowNo}: ${msg}`);
      skippedCount++;
      continue;
    }
    const isDup = row.duplicate !== null;
    if (isDup) duplicateCount++;
    // Per-row explicit decision overrides bulk duplicate policy.
    if (row.decision === "skip") {
      skippedCount++;
      continue;
    }
    if (isDup && row.decision !== "import") {
      if (input.duplicatePolicy === "skip_duplicates") {
        skippedCount++;
        continue;
      }
      if (input.duplicatePolicy === "reject_duplicates") {
        const dupMsg = `Duplicate of ${row.duplicate?.source}`;
        errors.push({ row: rowNo, rowNumber: rowNo, field: "duplicate", message: dupMsg, error: dupMsg });
        if (input.mode === "strict") throw new HttpError(400, `Row ${rowNo} is a duplicate`);
        skippedCount++;
        continue;
      }
    }
    toInsert.push(row);
  }
  return { toInsert, skippedCount, duplicateCount, errors };
}

export async function bulkImportToExam(examId: string, input: BulkInput, actor: AuthUser): Promise<CommitResult> {
  const exam = await assertExamManageable(examId, actor);
  const { toInsert, skippedCount, duplicateCount, errors } = resolveRows(input, await existingPrompts(examId, actor));
  if (toInsert.length === 0) {
    return { importedCount: 0, skippedCount, duplicateCount, errors };
  }

  const startOrder = await prisma.question.count({ where: { examId } });
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < toInsert.length; i++) {
      const r = toInsert[i];
      await tx.question.create({
        data: {
          examId,
          type: r.type,
          prompt: r.prompt,
          imageUrl: r.imageUrl || null,
          options: json(r.options),
          correctAnswer: json(r.correctAnswer),
          marksSchema: r.marksSchema ? (r.marksSchema as Prisma.InputJsonValue) : Prisma.JsonNull,
          acceptedBlanks: json(r.acceptedBlanks),
          partialCredit: Boolean(r.partialCredit),
          marks: r.marks,
          negativeMarks: r.negativeMarks,
          difficulty: r.difficulty,
          explanation: r.explanation ?? null,
          orderIndex: startOrder + i,
        },
      });
      if (input.saveToBank) {
        await tx.questionBankItem.create({
          data: {
            ownerId: actor.id,
            subject: r.subject?.trim() || exam.subject,
            topic: r.topic?.trim() || "General",
            difficulty: r.difficulty,
            type: r.type,
            prompt: r.prompt,
            imageUrl: r.imageUrl || null,
            options: json(r.options),
            correctAnswer: json(r.correctAnswer),
            acceptedBlanks: json(r.acceptedBlanks),
            partialCredit: Boolean(r.partialCredit),
            marks: r.marks,
            negativeMarks: r.negativeMarks,
            explanation: r.explanation ?? null,
          },
        });
      }
    }
    const agg = await tx.question.aggregate({ where: { examId }, _sum: { marks: true } });
    await tx.exam.update({ where: { id: examId }, data: { totalMarks: round2(agg._sum.marks ?? 0) } });
  });

  await logAudit({
    actor,
    action: "QUESTIONS_BULK_IMPORTED",
    targetType: "Exam",
    targetId: examId,
    details: { importedCount: toInsert.length, skippedCount, duplicateCount, errorCount: errors.length },
  });

  await logAudit({
    actor,
    action: "QUESTIONS_BULK_IMPORTED",
    targetType: "QuestionBank",
    targetId: actor.id,
    details: { importedCount: toInsert.length, skippedCount, duplicateCount, errorCount: errors.length },
  });
  return { importedCount: toInsert.length, skippedCount, duplicateCount, errors };
}

export async function bulkImportToBank(input: BulkInput, actor: AuthUser): Promise<CommitResult> {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot import questions");
  const { toInsert, skippedCount, duplicateCount, errors } = resolveRows(input, await existingPrompts(undefined, actor));
  if (toInsert.length > 0) {
    await prisma.$transaction(
      toInsert.map((r) =>
        prisma.questionBankItem.create({
          data: {
            ownerId: actor.id,
            subject: r.subject?.trim() || "General",
            topic: r.topic?.trim() || "General",
            difficulty: r.difficulty,
            type: r.type,
            prompt: r.prompt,
            imageUrl: r.imageUrl || null,
            options: json(r.options),
            correctAnswer: json(r.correctAnswer),
            acceptedBlanks: json(r.acceptedBlanks),
            partialCredit: Boolean(r.partialCredit),
            marks: r.marks,
            negativeMarks: r.negativeMarks,
            explanation: r.explanation ?? null,
          },
        })
      )
    );
  }
  return { importedCount: toInsert.length, skippedCount, duplicateCount, errors };
}
