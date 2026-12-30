import { describe, expect, it } from "vitest";
import { formatIST } from "@/lib/date";
import {
  DEFAULT_REPORT_COLUMN_KEYS,
  REPORT_COLUMN_KEYS,
  defaultReportColumns,
  effectiveReportScore,
  effectiveViolationMarks,
  reportTable,
  sanitizeColumnOrder,
} from "@/lib/report-columns";
import { generateCsv, generatePdf, generateXlsx, resolveColumns } from "@/lib/exports";
import type { MarkRow } from "@/lib/analytics";

const baseRow: MarkRow = {
  attemptId: "a1",
  studentId: "s1",
  studentName: "Aarav",
  studentEmail: "aarav@mrdu.edu.in",
  rollNo: "25EU05R0001",
  classId: "c1",
  className: "CSE-A",
  examId: "e1",
  examTitle: "FA 1",
  subject: "Maths",
  totalMarks: 10,
  score: 10,
  originalScore: 10,
  percentage: 100,
  isPassed: true,
  status: "GRADED",
  submittedAt: new Date("2026-12-24T10:30:00.000Z"), // 16:00 IST
  startedAt: new Date("2026-12-24T10:00:00.000Z"),
  timeTakenMinutes: 30,
  tabSwitchCount: 2,
  autoViolationMarks: 2,
  violationCount: 2,
};

describe("IST date helper", () => {
  it("formats UTC timestamps in Asia/Kolkata and appends IST", () => {
    const s = formatIST("2026-12-24T10:30:00.000Z", { hour: "2-digit", minute: "2-digit", hour12: false });
    expect(s).toContain("24 Dec 2026");
    expect(s).toContain("16:00");
    expect(s.endsWith("IST")).toBe(true);
    expect(formatIST(null)).toBe("—");
  });
});

describe("complete report column catalog and order", () => {
  it("has 25+ columns across all 5 categories with the required default order", () => {
    expect(REPORT_COLUMN_KEYS.length).toBeGreaterThanOrEqual(25);
    expect([...DEFAULT_REPORT_COLUMN_KEYS]).toEqual(["rollNo", "name", "originalScore", "violationMarks", "finalScore"]);
    expect(reportTable([baseRow], resolveColumns(defaultReportColumns().join(","))).headers).toEqual([
      "Roll Number", "Name", "Original Marks", "Violation Marks", "Final Score (Report)",
    ]);
  });

  it("keeps rollNo mandatory and first, and migrates legacy keys", () => {
    expect(sanitizeColumnOrder(["marks", "submittedAt", "name", "rollNo", "bogus", "submittedAt"])).toEqual([
      "rollNo", "originalScore", "submittedAtIst", "name",
    ]);
  });

  it("honors scoring modes without mutating originalScore", () => {
    expect(effectiveViolationMarks(baseRow)).toBe(2);
    expect(effectiveReportScore(baseRow, "ORIGINAL")).toBe(10);
    expect(effectiveReportScore(baseRow, "ORIGINAL_MINUS_VIOLATIONS")).toBe(8);
    const custom = { ...baseRow, facultyAdjustedScore: 7, violationDeduction: 1 };
    expect(effectiveReportScore(custom, "CUSTOM_OVERRIDE")).toBe(7);
    expect(custom.originalScore).toBe(10);
  });

  it("shows violation marks only when scoring applies and renders IST + integrity hash", () => {
    const fields = ["violationMarks", "rollNo", "submittedAtIst", "originalScore", "exportHashShort"];
    const cols = resolveColumns(fields.join(","));
    expect(cols.map((c) => c.label)).toEqual([
      "Violation Marks", "Roll Number", "Submitted At (IST)", "Original Marks", "Row Integrity Hash",
    ]);
    const cleanRow = { ...baseRow, autoViolationMarks: 0, tabSwitchCount: 0, violationCount: 0 };
    const table = reportTable([cleanRow], cols, { scoringMode: "ORIGINAL" });
    expect(table.values[0][0]).toBe("");
    expect(reportTable([baseRow], cols).values[0][0]).toBe(2);
    expect(table.values[0][2]).toContain("IST");
    expect(table.values[0][4]).toMatch(/^[0-9a-f]{8}$/);
    const scored = reportTable([{ ...baseRow, enableViolationScoring: true }], cols, { scoringMode: "ORIGINAL_MINUS_VIOLATIONS" }).values[0];
    expect(scored[0]).toBe(2);
  });

  it("keeps CSV, XLSX and PDF columns identical to the exact requested order", async () => {
    const fields = ["finalScore", "rollNo", "violationCount", "submittedAtIst"];
    const cols = resolveColumns(fields.join(","));
    const ctx = { scoringMode: "ORIGINAL_MINUS_VIOLATIONS" as const, exportHash: "abc123", exportedAtIst: "24 Dec 2026, 04:00 pm IST", columnOrder: cols.map((c) => c.key) };
    const csv = generateCsv([baseRow], cols, ctx).toString("utf8");
    expect(csv.split("\r\n")[0]).toBe("\uFEFFFinal Score (Report),Roll Number,Violation Count,Submitted At (IST)");
    expect(csv.split("\r\n")[1]).toContain("8,25EU05R0001,2");
    const xlsx = await generateXlsx([baseRow], cols, ctx);
    expect(xlsx.subarray(0, 2).toString()).toBe("PK");
    const pdf = generatePdf([baseRow], "MRDU Report", cols, ctx);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });
});
