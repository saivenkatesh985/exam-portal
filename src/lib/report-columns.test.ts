import { describe, expect, it } from "vitest";
import { formatIST } from "@/lib/date";
import {
  DEFAULT_REPORT_COLUMN_KEYS,
  normalizeReportColumns,
  orderedReportColumns,
  reportTable,
} from "@/lib/report-columns";
import { generateCsv, resolveColumns } from "@/lib/exports";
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

describe("ordered report columns and exports", () => {
  it("defaults to rollNo, name, originalScore, violationMarks", () => {
    expect([...DEFAULT_REPORT_COLUMN_KEYS]).toEqual(["rollNo", "name", "originalScore", "violationMarks"]);
    expect(orderedReportColumns([...DEFAULT_REPORT_COLUMN_KEYS]).map((c) => c.label)).toEqual([
      "Roll Number", "Name", "Original Marks", "Violation Marks",
    ]);
  });

  it("keeps rollNo mandatory, first, and deduplicates", () => {
    expect(normalizeReportColumns(["name", "rollNo", "name", "bogus"] as string[])).toEqual(["rollNo", "name"]);
  });

  it("hides violation marks unless opt-in scoring or manual deduction exists", () => {
    const cols = orderedReportColumns([...DEFAULT_REPORT_COLUMN_KEYS]);
    expect(reportTable([baseRow], cols).values[0][3]).toBe("");
    const scored = { ...baseRow, enableViolationScoring: true, violationDeduction: 2 };
    expect(reportTable([scored], cols).values[0][3]).toBe(2);
  });

  it("uses the exact requested order in CSV exports and IST submitted timestamps", () => {
    const fields = ["violationMarks", "rollNo", "submittedAtIst", "originalScore"];
    const cols = resolveColumns(fields.join(","));
    expect(cols.map((c) => c.label)).toEqual([
      "Violation Marks", "Roll No", "Submitted At (IST)", "Original Marks",
    ]);
    const csv = generateCsv([{ ...baseRow, enableViolationScoring: true, violationDeduction: 2 }], cols).toString("utf8");
    expect(csv.split("\r\n")[0]).toBe("\uFEFFViolation Marks,Roll No,Submitted At (IST),Original Marks");
    expect(csv).toContain("04:00 pm IST");
    expect(csv).toContain("IST");
  });
});
