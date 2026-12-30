import { gradeLetter, round2 } from "@/lib/utils";

export interface MarkRow {
  attemptId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentClass?: string | null;
  branch?: string | null;
  section?: string | null;
  year?: string | null;
  semester?: string | null;
  rollNo?: string | null;
  classId: string | null;
  className: string;
  examId: string;
  examTitle: string;
  subject: string;
  totalMarks: number;
  score: number;
  originalScore?: number | null;
  violationDeduction?: number;
  autoViolationMarks?: number;
  facultyAdjustedScore?: number | null;
  enableViolationScoring?: boolean;
  violationPenaltyPoints?: number;
  violationCount?: number;
  extensionOrAiAlertCount?: number;
  scoreOverrideReason?: string | null;
  scoreOverriddenByName?: string | null;
  scoreOverriddenAt?: Date | null;
  violationLogJson?: string | null;
  percentage: number;
  isPassed: boolean;
  status: string;
  submittedAt: Date | null;
  startedAt: Date;
  timeTakenMinutes: number;
  tabSwitchCount: number;
  fullscreenExitCount?: number;
  autoSubmittedForViolation?: boolean;
  violationReason?: string | null;
  attemptNumber?: number;
  attemptCount?: number;
  maxAttempts?: number | null;
  attemptScorePolicy?: string | null;
}

export interface QuestionAccuracyRow {
  questionId: string;
  orderIndex: number;
  prompt: string;
  type: string;
  marks: number;
  attemptedCount: number;
  correctCount: number;
  totalAwarded: number;
  responseCount: number;
}

export function passRate(rows: Array<{ isPassed: boolean }>): number {
  if (rows.length === 0) return 0;
  return round2((rows.filter((r) => r.isPassed).length / rows.length) * 100);
}

export function gradeDistribution(rows: Array<{ percentage: number }>) {
  const buckets = ["A", "B", "C", "D", "F"];
  const counts = new Map(buckets.map((b) => [b, 0]));
  for (const row of rows) {
    counts.set(gradeLetter(row.percentage), (counts.get(gradeLetter(row.percentage)) ?? 0) + 1);
  }
  return buckets.map((grade) => ({ grade, count: counts.get(grade) ?? 0 }));
}

export function scoreHistogram(rows: Array<{ percentage: number }>) {
  const buckets = Array.from({ length: 10 }, (_, i) => ({
    range: `${i * 10}-${i * 10 + 10}%`,
    count: 0,
  }));
  for (const row of rows) {
    const idx = Math.min(9, Math.max(0, Math.floor(row.percentage / 10)));
    buckets[idx].count++;
  }
  return buckets;
}

export function subjectAverages(rows: Array<{ subject: string; percentage: number }>) {
  const map = new Map<string, { total: number; count: number }>();
  for (const row of rows) {
    const cur = map.get(row.subject) ?? { total: 0, count: 0 };
    map.set(row.subject, { total: cur.total + row.percentage, count: cur.count + 1 });
  }
  return Array.from(map.entries())
    .map(([subject, v]) => ({ subject, average: round2(v.total / v.count), count: v.count }))
    .sort((a, b) => b.average - a.average);
}

export function classComparison(rows: Array<{ className: string; classId: string | null; percentage: number; isPassed: boolean }>) {
  const map = new Map<string, { classId: string | null; total: number; count: number; passed: number }>();
  for (const row of rows) {
    const key = row.className || "Unassigned";
    const cur = map.get(key) ?? { classId: row.classId, total: 0, count: 0, passed: 0 };
    map.set(key, {
      classId: cur.classId,
      total: cur.total + row.percentage,
      count: cur.count + 1,
      passed: cur.passed + (row.isPassed ? 1 : 0),
    });
  }
  return Array.from(map.entries())
    .map(([className, v]) => ({
      className,
      average: round2(v.total / v.count),
      passRate: round2((v.passed / v.count) * 100),
      attempts: v.count,
    }))
    .sort((a, b) => b.average - a.average);
}

export function participationTrends(rows: Array<{ submittedAt: Date | null }>) {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (!row.submittedAt) continue;
    const key = row.submittedAt.toISOString().slice(0, 7); // YYYY-MM
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, attempts]) => ({ month, attempts }));
}

export function summaryStats(rows: Array<{ percentage: number; timeTakenMinutes: number }>) {
  if (rows.length === 0) {
    return { highest: 0, lowest: 0, mean: 0, median: 0, averageTimeMinutes: 0, count: 0 };
  }
  const scores = rows.map((r) => r.percentage).sort((a, b) => a - b);
  const mid = Math.floor(scores.length / 2);
  const median = scores.length % 2 ? scores[mid] : round2((scores[mid - 1] + scores[mid]) / 2);
  const mean = round2(scores.reduce((a, b) => a + b, 0) / scores.length);
  const averageTimeMinutes = round2(rows.reduce((a, r) => a + r.timeTakenMinutes, 0) / rows.length);
  return {
    highest: round2(scores[scores.length - 1]),
    lowest: round2(scores[0]),
    mean,
    median,
    averageTimeMinutes,
    count: rows.length,
  };
}

export function questionAccuracy(rows: QuestionAccuracyRow[]) {
  return rows
    .map((q) => ({
      ...q,
      accuracy: q.responseCount > 0 ? round2((q.correctCount / q.responseCount) * 100) : 0,
      averageMarks: q.responseCount > 0 ? round2(q.totalAwarded / q.responseCount) : 0,
    }))
    .sort((a, b) => a.orderIndex - b.orderIndex);
}
