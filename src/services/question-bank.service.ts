import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { assertExamManageable } from "@/services/exams.service";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { importFromBankSchema, questionBankItemSchema } from "@/lib/validation";

type BankInput = z.infer<typeof questionBankItemSchema>;
type ImportInput = z.infer<typeof importFromBankSchema>;

const json = (v: unknown) => (v ?? Prisma.JsonNull) as Prisma.InputJsonValue;

export interface BankFilters {
  subject?: string;
  topic?: string;
  difficulty?: string;
  type?: string;
  search?: string;
}

export async function listQuestionBankItems(filters: BankFilters, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot access the question bank");
  const where: Prisma.QuestionBankItemWhereInput = {};
  if (actor.role === "FACULTY") where.ownerId = actor.id;
  if (filters.subject) where.subject = { contains: filters.subject };
  if (filters.topic) where.topic = { contains: filters.topic };
  if (filters.difficulty) where.difficulty = filters.difficulty;
  if (filters.type) where.type = filters.type;
  if (filters.search) {
    where.OR = [
      { prompt: { contains: filters.search } },
      { subject: { contains: filters.search } },
      { topic: { contains: filters.search } },
    ];
  }
  const [items, facets] = await Promise.all([
    prisma.questionBankItem.findMany({ where, orderBy: { updatedAt: "desc" } }),
    prisma.questionBankItem.findMany({
      where: actor.role === "FACULTY" ? { ownerId: actor.id } : {},
      select: { subject: true, topic: true, difficulty: true, type: true },
    }),
  ]);
  return {
    items,
    facets: {
      subjects: Array.from(new Set(facets.map((f) => f.subject))).sort(),
      topics: Array.from(new Set(facets.map((f) => f.topic))).sort(),
    },
  };
}

export async function createQuestionBankItem(input: BankInput, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot create question bank items");
  return prisma.questionBankItem.create({
    data: {
      ownerId: actor.id,
      subject: input.subject,
      topic: input.topic,
      difficulty: input.difficulty,
      type: input.type,
      prompt: input.prompt,
      imageUrl: input.imageUrl || null,
      options: json(input.options),
      correctAnswer: json(input.correctAnswer),
      acceptedBlanks: json(input.acceptedBlanks),
      partialCredit: input.partialCredit,
      marks: input.marks,
      negativeMarks: input.negativeMarks,
      explanation: input.explanation ?? null,
    },
  });
}

async function assertBankItemAccess(id: string, actor: AuthUser) {
  const item = await prisma.questionBankItem.findUnique({ where: { id } });
  if (!item) throw new HttpError(404, "Question bank item not found");
  if (actor.role === "FACULTY" && item.ownerId !== actor.id) {
    throw new HttpError(403, "You can only manage your own question bank items");
  }
  return item;
}

export async function updateQuestionBankItem(id: string, input: Partial<BankInput>, actor: AuthUser) {
  await assertBankItemAccess(id, actor);
  return prisma.questionBankItem.update({
    where: { id },
    data: {
      subject: input.subject,
      topic: input.topic,
      difficulty: input.difficulty,
      type: input.type,
      prompt: input.prompt,
      imageUrl: input.imageUrl === "" ? null : input.imageUrl,
      options: input.options === undefined ? undefined : json(input.options),
      correctAnswer: input.correctAnswer === undefined ? undefined : json(input.correctAnswer),
      acceptedBlanks: input.acceptedBlanks === undefined ? undefined : json(input.acceptedBlanks),
      partialCredit: input.partialCredit,
      marks: input.marks,
      negativeMarks: input.negativeMarks,
      explanation: input.explanation,
    },
  });
}

export async function deleteQuestionBankItem(id: string, actor: AuthUser) {
  await assertBankItemAccess(id, actor);
  await prisma.questionBankItem.delete({ where: { id } });
  return { id, deleted: true };
}

/** Deep-copies selected bank items into an exam's Question rows without linking/mutating the bank. */
export async function importBankItemsToExam(examId: string, input: ImportInput, actor: AuthUser) {
  await assertExamManageable(examId, actor);
  const items = await prisma.questionBankItem.findMany({
    where: {
      id: { in: input.itemIds },
      ...(actor.role === "FACULTY" ? { ownerId: actor.id } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
  if (items.length === 0) throw new HttpError(400, "No valid question bank items selected");

  const startOrder = await prisma.question.count({ where: { examId } });
  const created = await prisma.$transaction(async (tx) => {
    const rows = await tx.question.createManyAndReturn({
      data: items.map((item, idx) => ({
        examId,
        type: item.type,
        prompt: item.prompt,
        imageUrl: item.imageUrl,
        options: item.options === null ? Prisma.JsonNull : (structuredClone(item.options) as Prisma.InputJsonValue),
        correctAnswer: item.correctAnswer === null ? Prisma.JsonNull : (structuredClone(item.correctAnswer) as Prisma.InputJsonValue),
        acceptedBlanks: item.acceptedBlanks === null ? Prisma.JsonNull : (structuredClone(item.acceptedBlanks) as Prisma.InputJsonValue),
        partialCredit: item.partialCredit,
        marks: item.marks,
        negativeMarks: item.negativeMarks,
        difficulty: item.difficulty,
        explanation: item.explanation,
        orderIndex: startOrder + idx,
      })),
    });
    const agg = await tx.question.aggregate({ where: { examId }, _sum: { marks: true } });
    await tx.exam.update({ where: { id: examId }, data: { totalMarks: round2(agg._sum.marks ?? 0) } });
    return rows;
  });
  return { imported: created.length, questions: created };
}
