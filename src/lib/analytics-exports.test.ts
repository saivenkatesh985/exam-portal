import { describe, expect, it } from "vitest";
import {
  classComparison,
  gradeDistribution,
  participationTrends,
  passRate,
  scoreHistogram,
  subjectAverages,
  summaryStats,
  type MarkRow,
} from "@/lib/analytics";
import { ESSENTIAL_COLUMN_KEYS, generateCsv, generatePdf, generateXlsx, resolveColumns } from "@/lib/exports";

const row = (overrides: Partial<MarkRow> = {}): MarkRow => ({
  attemptId: "a1",
  studentId: "s1",
  studentName: "Aarav Sharma",
  studentEmail: "25eu05r0001@mrdu.edu.in",
  classId: "c1",
  className: "Class 10 — A",
  examId: "e1",
  examTitle: "Final",
  subject: "Science",
  totalMarks: 20,
  score: 16,
  percentage: 80,
  isPassed: true,
  status: "GRADED",
  submittedAt: new Date("2026-11-15T10:00:00Z"),
  startedAt: new Date("2026-11-15T09:30:00Z"),
  timeTakenMinutes: 30,
  tabSwitchCount: 0,
  ...overrides,
});

describe("analytics helpers", () => {
  const rows = [
    row({ studentId: "s1", percentage: 92, isPassed: true, subject: "Science", className: "A" }),
    row({ studentId: "s2", percentage: 78, isPassed: true, subject: "Science", className: "A" }),
    row({ studentId: "s3", percentage: 55, isPassed: true, subject: "Maths", className: "B" }),
    row({ studentId: "s4", percentage: 30, isPassed: false, subject: "Maths", className: "B" }),
  ];

  it("computes pass rate and grade buckets", () => {
    expect(passRate(rows)).toBe(75);
    expect(gradeDistribution(rows)).toEqual([
      { grade: "A", count: 1 },
      { grade: "B", count: 1 },
      { grade: "C", count: 0 },
      { grade: "D", count: 1 },
      { grade: "F", count: 1 },
    ]);
  });

  it("computes subject averages and class comparisons", () => {
    expect(subjectAverages(rows)).toEqual([
      { subject: "Science", average: 85, count: 2 },
      { subject: "Maths", average: 42.5, count: 2 },
    ]);
    expect(classComparison(rows).map((c) => c.passRate)).toEqual([100, 50]);
  });

  it("builds 10-bucket score histogram and participation trends", () => {
    expect(scoreHistogram(rows)).toHaveLength(10);
    expect(scoreHistogram(rows)[9].count).toBe(1);
    expect(participationTrends(rows)).toEqual([{ month: "2026-11", attempts: 4 }]);
  });

  it("computes mean, median, highest, lowest, and average time", () => {
    const stats = summaryStats(rows);
    expect(stats.highest).toBe(92);
    expect(stats.lowest).toBe(30);
    expect(stats.mean).toBe(63.75);
    expect(stats.median).toBe(66.5);
    expect(stats.averageTimeMinutes).toBe(30);
  });
});

describe("export generators", () => {
  it("generates CSV with header and escaped values", () => {
    const csv = generateCsv([row({ studentName: 'Sharma, "Aarav"' })]).toString("utf8");
    expect(csv).toContain("Name");
    expect(csv).toContain('"Sharma, ""Aarav"""');
    expect(csv).toContain("PASS");
  });

  it("generates a valid XLSX workbook buffer", async () => {
    const xlsx = await generateXlsx([row()]);
    expect(xlsx.subarray(0, 2).toString()).toBe("PK");
    expect(xlsx.length).toBeGreaterThan(1000);
  });

  it("generates a PDF buffer with %PDF header", () => {
    const pdf = generatePdf([row()]);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("supports choosing only requested columns (essential preset)", () => {
    const cols = resolveColumns(ESSENTIAL_COLUMN_KEYS.join(","));
    expect(cols.map((c) => c.label)).toEqual([
      "Roll Number", "Name", "Exam Title", "Original Marks", "Grade", "Submitted At (IST)",
    ]);
    const csv = generateCsv([row({ rollNo: "25EU05R0001" })], cols).toString("utf8");
    expect(csv.split("\r\n")[0]).toBe("\uFEFFRoll Number,Name,Exam Title,Original Marks,Grade,Submitted At (IST)");
    expect(csv).toContain("25EU05R0001");
    expect(csv).not.toContain("Tab Switches");
    expect(resolveColumns("").length).toBeGreaterThan(10);
  });
});
