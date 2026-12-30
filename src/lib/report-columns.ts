import type { MarkRow } from "@/lib/analytics";
import { formatIST } from "@/lib/date";
import { gradeLetter, round2 } from "@/lib/utils";
import { rowIntegrityHash } from "@/lib/row-hash";

export type ReportColumnCategory = "Identity" | "Scoring" | "Timing" | "Telemetry" | "Audit";
export type ScoringMode = "ORIGINAL" | "ORIGINAL_MINUS_VIOLATIONS" | "CUSTOM_OVERRIDE";

export const SCORING_MODES: Array<{ value: ScoringMode; label: string }> = [
  { value: "ORIGINAL", label: "Original Marks (Keep Full Score)" },
  { value: "ORIGINAL_MINUS_VIOLATIONS", label: "Original - Violation Marks" },
  { value: "CUSTOM_OVERRIDE", label: "Custom Override" },
];

export const REPORT_CATEGORIES: ReportColumnCategory[] = [
  "Identity", "Scoring", "Timing", "Telemetry", "Audit",
];

export const DEFAULT_REPORT_COLUMN_KEYS = [
  "rollNo",
  "name",
  "originalScore",
  "violationMarks",
  "finalScore",
] as const;

export interface ReportColumnDef {
  key: string;
  label: string;
  category: ReportColumnCategory;
  mandatory?: boolean;
  value: (row: MarkRow, ctx?: ReportContext) => string | number;
}

export interface ReportContext {
  scoringMode?: ScoringMode;
  exportHash?: string;
}

const IST_TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: true };

/** Effective violation marks: Faculty manual deduction if overridden, else auto-calculated marks. */
export function effectiveViolationMarks(row: MarkRow): number {
  if ((row.violationDeduction ?? 0) > 0) return round2(row.violationDeduction ?? 0);
  return round2(Math.min(row.totalMarks, Math.max(0, row.autoViolationMarks ?? 0)));
}

function showViolationMarks(row: MarkRow): boolean {
  return Boolean(
    row.enableViolationScoring ||
      (row.autoViolationMarks ?? 0) > 0 ||
      (row.violationDeduction ?? 0) > 0 ||
      row.facultyAdjustedScore != null
  );
}

export function effectiveReportScore(row: MarkRow, mode: ScoringMode = "ORIGINAL"): number {
  const original = round2(row.originalScore ?? row.score);
  if (mode === "ORIGINAL_MINUS_VIOLATIONS") {
    return round2(Math.max(0, original - effectiveViolationMarks(row)));
  }
  if (mode === "CUSTOM_OVERRIDE" && row.facultyAdjustedScore != null) {
    return round2(row.facultyAdjustedScore);
  }
  return original;
}

function violationLogSummary(row: MarkRow): string {
  if (!row.violationLogJson) return "";
  try {
    const parsed: unknown = JSON.parse(row.violationLogJson);
    if (!Array.isArray(parsed)) return "";
    const counts = new Map<string, number>();
    for (const e of parsed) {
      if (e && typeof e === "object" && typeof (e as { type?: unknown }).type === "string") {
        const t = (e as { type: string }).type;
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([t, n]) => `${t}×${n}`).join("; ");
  } catch {
    return "";
  }
}

/** Complete Faculty/Admin report column catalog (33 columns across 5 categories). */
export const REPORT_COLUMNS: Record<string, ReportColumnDef> = {
  // Student & Identity
  rollNo: { key: "rollNo", label: "Roll Number", category: "Identity", mandatory: true, value: (r) => r.rollNo?.trim() || "N/A" },
  name: { key: "name", label: "Name", category: "Identity", value: (r) => r.studentName },
  email: { key: "email", label: "Email", category: "Identity", value: (r) => r.studentEmail },
  department: { key: "department", label: "Department", category: "Identity", value: (r) => r.branch?.trim() || r.studentClass?.trim() || "N/A" },
  section: { key: "section", label: "Section", category: "Identity", value: (r) => r.section?.trim() || "N/A" },
  batch: { key: "batch", label: "Batch", category: "Identity", value: (r) => [r.year, r.semester].filter(Boolean).join(" · ") || "N/A" },

  // Scoring & Grading
  originalScore: { key: "originalScore", label: "Original Marks", category: "Scoring", value: (r) => round2(r.originalScore ?? r.score) },
  maxMarks: { key: "maxMarks", label: "Max Marks", category: "Scoring", value: (r) => round2(r.totalMarks) },
  percentage: { key: "percentage", label: "Percentage", category: "Scoring", value: (r) => `${round2(r.percentage)}%` },
  grade: { key: "grade", label: "Grade", category: "Scoring", value: (r) => gradeLetter(r.percentage) },
  passStatus: { key: "passStatus", label: "Pass Status", category: "Scoring", value: (r) => (r.isPassed ? "PASS" : "FAIL") },
  violationDeduction: { key: "violationDeduction", label: "Violation Deduction", category: "Scoring", value: (r) => (showViolationMarks(r) ? round2(r.violationDeduction ?? 0) : "") },
  violationMarks: { key: "violationMarks", label: "Violation Marks", category: "Scoring", value: (r) => (showViolationMarks(r) ? effectiveViolationMarks(r) : "") },
  facultyAdjustedScore: { key: "facultyAdjustedScore", label: "Faculty Adjusted Score", category: "Scoring", value: (r) => (r.facultyAdjustedScore != null ? round2(r.facultyAdjustedScore) : "") },
  finalScore: { key: "finalScore", label: "Final Score (Report)", category: "Scoring", value: (r, ctx) => effectiveReportScore(r, ctx?.scoringMode) },

  // Attempt & Timing (IST)
  attemptNumber: { key: "attemptNumber", label: "Attempt #", category: "Timing", value: (r) => r.attemptNumber ?? 1 },
  status: { key: "status", label: "Status", category: "Timing", value: (r) => r.status },
  submissionMode: { key: "submissionMode", label: "Submission Mode", category: "Timing", value: (r) => (r.autoSubmittedForViolation ? "AUTO_SUBMIT" : "MANUAL") },
  autoSubmittedForViolation: { key: "autoSubmittedForViolation", label: "Auto-Submitted (Violation)", category: "Timing", value: (r) => (r.autoSubmittedForViolation ? "YES" : "NO") },
  startedAtIst: { key: "startedAtIst", label: "Started At (IST)", category: "Timing", value: (r) => formatIST(r.startedAt, IST_TIME) },
  submittedAtIst: { key: "submittedAtIst", label: "Submitted At (IST)", category: "Timing", value: (r) => formatIST(r.submittedAt, IST_TIME) },
  durationFormatted: { key: "durationFormatted", label: "Duration", category: "Timing", value: (r) => `${round2(r.timeTakenMinutes)} min` },

  // Anti-Cheat Telemetry
  violationCount: { key: "violationCount", label: "Violation Count", category: "Telemetry", value: (r) => r.violationCount ?? r.tabSwitchCount + (r.fullscreenExitCount ?? 0) + (r.extensionOrAiAlertCount ?? 0) },
  tabSwitchCount: { key: "tabSwitchCount", label: "Tab Switches", category: "Telemetry", value: (r) => r.tabSwitchCount },
  fullscreenExitCount: { key: "fullscreenExitCount", label: "Fullscreen Exits", category: "Telemetry", value: (r) => r.fullscreenExitCount ?? 0 },
  extensionOrAiAlertCount: { key: "extensionOrAiAlertCount", label: "Focus / Copy / AI Alerts", category: "Telemetry", value: (r) => r.extensionOrAiAlertCount ?? 0 },
  violationReason: { key: "violationReason", label: "Violation Reason", category: "Telemetry", value: (r) => r.violationReason ?? "" },
  violationLogSummary: { key: "violationLogSummary", label: "Violation Log Summary", category: "Telemetry", value: (r) => violationLogSummary(r) },

  // Audit & Integrity
  overrideReason: { key: "overrideReason", label: "Override Reason", category: "Audit", value: (r) => r.scoreOverrideReason ?? "" },
  overriddenBy: { key: "overriddenBy", label: "Overridden By", category: "Audit", value: (r) => r.scoreOverriddenByName ?? "" },
  overriddenAtIst: { key: "overriddenAtIst", label: "Overridden At (IST)", category: "Audit", value: (r) => formatIST(r.scoreOverriddenAt, IST_TIME) },
  exportHashShort: { key: "exportHashShort", label: "Row Integrity Hash", category: "Audit", value: (r) => rowIntegrityHash(r) },
};

export const REPORT_COLUMN_KEYS = Object.keys(REPORT_COLUMNS);
export type ReportColumnKey = keyof typeof REPORT_COLUMNS;

const LEGACY_KEY_MAP: Record<string, string> = {
  studentName: "name",
  marks: "originalScore",
  totalMarks: "maxMarks",
  submittedAt: "submittedAtIst",
  tabSwitches: "tabSwitchCount",
  fullscreenExits: "fullscreenExitCount",
  studentId: "rollNo",
};

/** Sanitizes persisted/localStorage column order: migrates legacy keys, dedupes, forces rollNo first. */
export function sanitizeColumnOrder(keys: string[] | null | undefined): ReportColumnKey[] {
  const out: ReportColumnKey[] = ["rollNo"];
  for (const raw of keys ?? []) {
    const key = LEGACY_KEY_MAP[raw] ?? raw;
    if (key !== "rollNo" && key in REPORT_COLUMNS && !out.includes(key as ReportColumnKey)) {
      out.push(key as ReportColumnKey);
    }
  }
  return out;
}

export function defaultReportColumns(): ReportColumnKey[] {
  return sanitizeColumnOrder([...DEFAULT_REPORT_COLUMN_KEYS]);
}

export function orderedReportColumns(keys: ReportColumnKey[] | string[]) {
  return sanitizeColumnOrder(keys).map((key) => REPORT_COLUMNS[key]);
}

export function reportTable(
  rows: MarkRow[],
  columns: Array<{ key: string; label: string; value: (r: MarkRow, ctx?: ReportContext) => string | number }>,
  ctx?: ReportContext
) {
  return {
    headers: columns.map((c) => c.label),
    values: rows.map((r) => columns.map((c) => c.value(r, ctx))),
  };
}
