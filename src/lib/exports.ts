import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { MarkRow } from "@/lib/analytics";
import { gradeLetter, round2 } from "@/lib/utils";

export type ExportFormat = "csv" | "xlsx" | "pdf";

export interface ExportColumn {
  key: string;
  label: string;
  value: (r: MarkRow) => string | number;
}

/** All available marksheet columns in canonical order. */
export const EXPORT_COLUMNS: ExportColumn[] = [
  { key: "rollNo", label: "Roll No", value: (r) => r.rollNo?.trim() || "N/A" },
  { key: "name", label: "Student Name", value: (r) => r.studentName },
  { key: "studentId", label: "Student ID", value: (r) => r.studentId },
  { key: "branch", label: "Branch", value: (r) => r.branch?.trim() || r.studentClass?.trim() || "N/A" },
  { key: "section", label: "Section", value: (r) => r.section?.trim() || "N/A" },
  { key: "email", label: "Email", value: (r) => r.studentEmail },
  { key: "className", label: "Class", value: (r) => r.className || "Unassigned" },
  { key: "examTitle", label: "Exam", value: (r) => r.examTitle },
  { key: "subject", label: "Subject", value: (r) => r.subject },
  { key: "attemptNumber", label: "Attempt #", value: (r) => r.attemptNumber ?? 1 },
  { key: "marks", label: "Marks", value: (r) => round2(r.score) },
  { key: "totalMarks", label: "Total Marks", value: (r) => round2(r.totalMarks) },
  { key: "percentage", label: "Percentage", value: (r) => round2(r.percentage) },
  { key: "grade", label: "Grade", value: (r) => gradeLetter(r.percentage) },
  { key: "result", label: "Result", value: (r) => (r.isPassed ? "PASS" : "FAIL") },
  { key: "status", label: "Status", value: (r) => r.status },
  { key: "timeTaken", label: "Time Taken (min)", value: (r) => r.timeTakenMinutes },
  { key: "tabSwitches", label: "Tab Switches", value: (r) => r.tabSwitchCount },
  { key: "fullscreenExits", label: "Fullscreen Exits", value: (r) => r.fullscreenExitCount ?? 0 },
  { key: "autoSubmitted", label: "Auto-Submitted (Violation)", value: (r) => (r.autoSubmittedForViolation ? "YES" : "NO") },
  { key: "violationReason", label: "Violation Reason", value: (r) => r.violationReason ?? "" },
  { key: "submittedAt", label: "Submitted At", value: (r) => (r.submittedAt ? r.submittedAt.toISOString() : "") },
];

export const ALL_COLUMN_KEYS = EXPORT_COLUMNS.map((c) => c.key);
export const ESSENTIAL_COLUMN_KEYS = ["rollNo", "name", "examTitle", "marks", "grade", "submittedAt"];

export function resolveColumns(fields?: string | string[] | null): ExportColumn[] {
  if (!fields || (Array.isArray(fields) && fields.length === 0)) return EXPORT_COLUMNS;
  const requested = (Array.isArray(fields) ? fields : String(fields).split(","))
    .map((k) => String(k).trim())
    .filter(Boolean);
  if (requested.length === 0) return EXPORT_COLUMNS;
  const byKey = new Map(EXPORT_COLUMNS.map((c) => [c.key, c]));
  // Preserve canonical column order, deduplicated.
  return EXPORT_COLUMNS.filter((c) => requested.includes(c.key));
}

export function exportTable(rows: MarkRow[], columns: ExportColumn[] = EXPORT_COLUMNS) {
  return {
    headers: columns.map((c) => c.label),
    values: rows.map((r) => columns.map((c) => c.value(r))),
  };
}

export function marksheetValues(rows: MarkRow[]): (string | number)[][] {
  return exportTable(rows).values;
}

function escapeCsv(value: string | number): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function generateCsv(rows: MarkRow[], columns: ExportColumn[] = EXPORT_COLUMNS): Buffer {
  const { headers, values } = exportTable(rows, columns);
  const lines = [headers, ...values].map((line) => line.map(escapeCsv).join(","));
  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

export async function generateXlsx(rows: MarkRow[], columns: ExportColumn[] = EXPORT_COLUMNS): Promise<Buffer> {
  const { headers, values } = exportTable(rows, columns);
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
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  sheet.getRow(1).alignment = { vertical: "middle", horizontal: "center" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: `${sheet.getColumn(headers.length).letter}${Math.max(1, rows.length + 1)}` };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function generatePdf(rows: MarkRow[], title = "Examination Marksheet", columns: ExportColumn[] = EXPORT_COLUMNS): Buffer {
  const { headers, values } = exportTable(rows, columns);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text(title, 40, 42);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString("en-US")}  |  Records: ${rows.length}`, 40, 58);
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: 72,
    head: [headers],
    body: values.map((r) => r.map((v) => String(v))),
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 4 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 30, right: 30 },
  });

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
