import { HttpError } from "@/lib/http";
import { buildMarkRows, type MarksFilters } from "@/services/marks.service";
import {
  generateCsv, generatePdf, generateXlsx, exportContentType, exportFilename,
  resolveColumns, type ExportFormat,
} from "@/lib/exports";
import type { AuthUser } from "@/lib/auth";

export async function exportMarksheet(
  filters: MarksFilters & { format: ExportFormat; fields?: string },
  actor: AuthUser
) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot export marksheets");
  const rows = await buildMarkRows(filters, actor);
  const tag = filters.examId || filters.classId || filters.studentId || "all";
  const columns = resolveColumns(filters.fields);

  let data: Buffer;
  switch (filters.format) {
    case "csv":
      data = generateCsv(rows, columns);
      break;
    case "xlsx":
      data = await generateXlsx(rows, columns);
      break;
    case "pdf":
      data = generatePdf(rows, "MRDU — Examination Marksheet", columns);
      break;
    default:
      throw new HttpError(400, "Unsupported export format");
  }

  return {
    data,
    contentType: exportContentType(filters.format),
    filename: exportFilename(filters.format, tag),
    count: rows.length,
  };
}
