import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { HttpError } from "@/lib/http";
import { buildMarkRows, type MarksFilters } from "@/services/marks.service";
import { logAudit } from "@/services/audit.service";
import { formatIST } from "@/lib/date";
import type { ScoringMode } from "@/lib/report-columns";
import {
  generateCsv, generatePdf, generateXlsx, exportContentType, exportFilename,
  resolveColumns, type ExportContext, type ExportFormat,
} from "@/lib/exports";
import type { AuthUser } from "@/lib/auth";

export async function exportMarksheet(
  filters: MarksFilters & { format: ExportFormat; fields?: string; scoringMode?: ScoringMode },
  actor: AuthUser
) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot export marksheets");
  const rows = await buildMarkRows(filters, actor);
  const tag = filters.examId || filters.classId || filters.studentId || "all";
  const columns = resolveColumns(filters.fields);
  const scoringMode = filters.scoringMode ?? "ORIGINAL";
  const exportedAtIst = formatIST(new Date(), { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
  const columnOrder = columns.map((c) => c.key);

  const exportHash = createHash("sha256")
    .update(JSON.stringify({
      examId: filters.examId ?? null,
      exportedAtIst,
      exportedById: actor.id,
      format: filters.format,
      columnOrder,
      scoringMode,
      rows: rows.map((r) => ({
        attemptId: r.attemptId,
        rollNo: r.rollNo ?? null,
        originalScore: r.originalScore ?? r.score,
        violationCount: r.violationCount ?? 0,
        violationDeduction: r.violationDeduction ?? 0,
        autoViolationMarks: r.autoViolationMarks ?? 0,
        facultyAdjustedScore: r.facultyAdjustedScore ?? null,
      })),
    }))
    .digest("hex");

  const pngPath = path.join(process.cwd(), "public", "images", "mrdu-logo.png");
  const jpegPath = path.join(process.cwd(), "public", "images", "images.jpeg");
  const logoDataUrl = existsSync(pngPath)
    ? `data:image/png;base64,${readFileSync(pngPath).toString("base64")}`
    : existsSync(jpegPath)
      ? `data:image/jpeg;base64,${readFileSync(jpegPath).toString("base64")}`
      : undefined;

  const ctx: ExportContext = {
    scoringMode,
    exportHash,
    exportedAtIst,
    columnOrder,
    examTitle: rows[0]?.examTitle,
    logoDataUrl,
  };

  let data: Buffer;
  switch (filters.format) {
    case "csv":
      data = generateCsv(rows, columns, ctx);
      break;
    case "xlsx":
      data = await generateXlsx(rows, columns, ctx);
      break;
    case "pdf":
      data = generatePdf(rows, "MRDU — Examination Marksheet", columns, ctx);
      break;
    default:
      throw new HttpError(400, "Unsupported export format");
  }

  await logAudit({
    actor,
    action: "REPORT_EXPORTED",
    targetType: "Exam",
    targetId: filters.examId ?? "ALL",
    details: {
      format: filters.format,
      columnOrder,
      scoringMode,
      exportHash,
      exportedAtIst,
      recordCount: rows.length,
    },
  });

  return {
    data,
    contentType: exportContentType(filters.format),
    filename: exportFilename(filters.format, tag),
    count: rows.length,
    exportHash,
    exportedAtIst,
  };
}
