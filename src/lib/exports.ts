import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { MarkRow } from "@/lib/analytics";
import { formatIST } from "@/lib/date";
import { gradeLetter, round2 } from "@/lib/utils";
import { REPORT_COLUMNS } from "@/lib/report-columns";
import type { ReportContext } from "@/lib/report-columns";

export type ExportFormat = "csv" | "xlsx" | "pdf";
export type ExportContext = ReportContext & {
  exportedAtIst?: string;
  columnOrder?: string[];
  examTitle?: string;
  logoDataUrl?: string;
};

export interface ExportColumn {
  key: string;
  label: string;
  value: (r: MarkRow, ctx?: ExportContext) => string | number;
}

/** Report catalog columns — exact labels and order used by the on-screen report table. */
const REPORT_EXPORT_COLUMNS: ExportColumn[] = Object.values(REPORT_COLUMNS).map((def) => ({
  key: def.key,
  label: def.label,
  value: (r, ctx) => def.value(r, ctx),
}));

/** Backward-compatible legacy keys for older saved presets and exports. */
const LEGACY_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "studentId", label: "Student ID", value: (r) => r.studentId },
  { key: "branch", label: "Branch", value: (r) => r.branch?.trim() || r.studentClass?.trim() || "N/A" },
  { key: "className", label: "Class", value: (r) => r.className || "Unassigned" },
  { key: "examTitle", label: "Exam", value: (r) => r.examTitle },
  { key: "subject", label: "Subject", value: (r) => r.subject },
  { key: "marks", label: "Marks", value: (r) => round2(r.originalScore ?? r.score) },
  { key: "totalMarks", label: "Total Marks", value: (r) => round2(r.totalMarks) },
  { key: "percentage", label: "Percentage", value: (r) => `${round2(r.percentage)}%` },
  { key: "grade", label: "Grade", value: (r) => gradeLetter(r.percentage) },
  { key: "result", label: "Result", value: (r) => (r.isPassed ? "PASS" : "FAIL") },
  { key: "status", label: "Status", value: (r) => r.status },
  { key: "timeTaken", label: "Time Taken (min)", value: (r) => r.timeTakenMinutes },
  { key: "tabSwitches", label: "Tab Switches", value: (r) => r.tabSwitchCount },
  { key: "fullscreenExits", label: "Fullscreen Exits", value: (r) => r.fullscreenExitCount ?? 0 },
  { key: "autoSubmitted", label: "Auto-Submitted (Violation)", value: (r) => (r.autoSubmittedForViolation ? "YES" : "NO") },
  { key: "submittedAt", label: "Submitted At", value: (r) => formatIST(r.submittedAt, { hour: "2-digit", minute: "2-digit", hour12: true }) },
];

const KEY_ALIASES: Record<string, string> = {
  studentName: "name",
  marks: "originalScore",
  totalMarks: "maxMarks",
  submittedAt: "submittedAtIst",
  tabSwitches: "tabSwitchCount",
  fullscreenExits: "fullscreenExitCount",
  autoSubmitted: "autoSubmittedForViolation",
  timeTaken: "durationFormatted",
  result: "passStatus",
};

export const EXPORT_COLUMNS: ExportColumn[] = [
  ...REPORT_EXPORT_COLUMNS,
  ...LEGACY_EXPORT_COLUMNS.filter((c) => !REPORT_COLUMNS[c.key]),
];

export const ALL_COLUMN_KEYS = EXPORT_COLUMNS.map((c) => c.key);
export const ESSENTIAL_COLUMN_KEYS = ["rollNo", "name", "examTitle", "marks", "grade", "submittedAt"];

/** Sensible printable default when no explicit column order is supplied. */
export const DEFAULT_EXPORT_COLUMN_KEYS = [
  "rollNo", "name", "email", "department", "section",
  "examTitle", "originalScore", "maxMarks", "percentage", "grade", "passStatus",
  "violationMarks", "finalScore", "submittedAtIst",
];

const DEFAULT_COLUMNS = DEFAULT_EXPORT_COLUMN_KEYS
  .map((key) => EXPORT_COLUMNS.find((c) => c.key === key))
  .filter((c): c is ExportColumn => Boolean(c));

/** Preserves the exact requested column order (with legacy aliases resolved). */
export function resolveColumns(fields?: string | string[] | null): ExportColumn[] {
  if (!fields || (Array.isArray(fields) && fields.length === 0)) return DEFAULT_COLUMNS;
  const requested = (Array.isArray(fields) ? fields : String(fields).split(","))
    .map((k) => String(k).trim())
    .filter(Boolean);
  if (requested.length === 0) return EXPORT_COLUMNS;
  const byKey = new Map(EXPORT_COLUMNS.map((c) => [c.key, c]));
  const seen = new Set<string>();
  const out: ExportColumn[] = [];
  for (const field of requested) {
    const key = KEY_ALIASES[field] ?? field;
    if (byKey.has(key) && !seen.has(key)) {
      out.push(byKey.get(key)!);
      seen.add(key);
    }
  }
  return out.length ? out : EXPORT_COLUMNS;
}

export function exportTable(rows: MarkRow[], columns: ExportColumn[] = DEFAULT_COLUMNS, ctx?: ExportContext) {
  return {
    headers: columns.map((c) => c.label),
    values: rows.map((r) => columns.map((c) => c.value(r, ctx))),
  };
}

export function marksheetValues(rows: MarkRow[]): (string | number)[][] {
  return exportTable(rows).values;
}

function escapeCsv(value: string | number): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function generateCsv(rows: MarkRow[], columns: ExportColumn[] = DEFAULT_COLUMNS, ctx?: ExportContext): Buffer {
  const { headers, values } = exportTable(rows, columns, ctx);
  const lines = [headers, ...values].map((line) => line.map(escapeCsv).join(","));
  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

export async function generateXlsx(
  rows: MarkRow[],
  columns: ExportColumn[] = DEFAULT_COLUMNS,
  ctx?: ExportContext
): Promise<Buffer> {
  const { headers, values } = exportTable(rows, columns, ctx);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MRDU Exam Portal";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Marksheet");
  sheet.columns = headers.map((header) => ({ header, key: header, width: Math.max(14, header.length + 3) }));

  for (const row of values) {
    const record: Record<string, string | number> = {};
    headers.forEach((h, i) => (record[h] = row[i]));
    sheet.addRow(record);
  }
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF13294B" } };
  sheet.getRow(1).alignment = { vertical: "middle", horizontal: "center" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: `${sheet.getColumn(headers.length).letter}${Math.max(1, rows.length + 1)}` };
  await sheet.protect("mrdu-readonly", { selectLockedCells: false, formatCells: false, sort: false, autoFilter: false } as never);

  const meta = workbook.addWorksheet("Export Integrity");
  meta.columns = [{ header: "Property", key: "property", width: 26 }, { header: "Value", key: "value", width: 90 }];
  meta.addRows([
    { property: "Institution", value: "Malla Reddy (MR) Deemed to be University" },
    { property: "Exported At", value: ctx?.exportedAtIst ?? formatIST(new Date(), { hour: "2-digit", minute: "2-digit", hour12: true }) },
    { property: "Exported By", value: "Faculty / Primary Admin (authenticated)" },
    { property: "Scoring Mode", value: ctx?.scoringMode ?? "ORIGINAL" },
    { property: "Column Order", value: (ctx?.columnOrder ?? columns.map((c) => c.key)).join(",") },
    { property: "Export Hash", value: ctx?.exportHash ?? "n/a" },
    { property: "Record Count", value: rows.length },
    { property: "Sheet Protection", value: "Locked" },
  ]);
  meta.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  meta.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF13294B" } };
  const xlsxLogo = ctx?.logoDataUrl?.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (xlsxLogo) {
    const imageId = workbook.addImage({ base64: xlsxLogo[2], extension: xlsxLogo[1] as "png" | "jpeg" });
    meta.addImage(imageId, { tl: { col: 2, row: 0 }, ext: { width: 64, height: 67 } });
  }
  await meta.protect("mrdu-readonly", {} as never);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function generatePdf(
  rows: MarkRow[],
  title = "MRDU - Examination Marksheet",
  columns: ExportColumn[] = DEFAULT_COLUMNS,
  ctx?: ExportContext
): Buffer {
  const { headers, values } = exportTable(rows, columns, ctx);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setProperties({ title, subject: "MRDU examination report", creator: "MRDU Exam Portal" });
  const pdfLogo = ctx?.logoDataUrl?.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  const hasLogo = Boolean(pdfLogo);
  if (pdfLogo) doc.addImage(pdfLogo[2], pdfLogo[1].toUpperCase(), 40, 18, 28, 30);
  doc.setFontSize(16);
  doc.text(title, hasLogo ? 76 : 40, 42);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated: ${ctx?.exportedAtIst ?? formatIST(new Date(), { hour: "2-digit", minute: "2-digit", hour12: true })}  |  Records: ${rows.length}  |  Scoring: ${ctx?.scoringMode ?? "ORIGINAL"}`,
    hasLogo ? 76 : 40, 58
  );
  doc.setTextColor(0, 0, 0);

  const dense = columns.length > 20;
  autoTable(doc, {
    startY: 72,
    head: [headers],
    body: values.map((r) => r.map((v) => String(v))),
    theme: "grid",
    styles: { fontSize: dense ? 6 : 7.5, cellPadding: dense ? 2.5 : 4, overflow: "linebreak" },
    headStyles: { fillColor: [19, 41, 75], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 24, right: 24 },
    tableWidth: "auto",
  });

  // Integrity footer (no watermark).
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Export Hash: ${ctx?.exportHash ?? "n/a"}  |  Verified in IST  |  originalScore is immutable`, 24, pageHeight - 18);

  return Buffer.from(doc.output("arraybuffer"));
}

export function exportFilename(format: ExportFormat, filterTag = "all"): string {
  const safe = filterTag.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "all";
  const ext = format === "xlsx" ? "xlsx" : format;
  return `marks_${safe}_${new Date().toISOString().slice(0, 10)}.${ext}`;
}

export function exportContentType(format: ExportFormat): string {
  switch (format) {
    case "csv":
      return "text/csv; charset=utf-8";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "pdf":
      return "application/pdf";
  }
}
