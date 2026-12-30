import type { MarkRow } from "@/lib/analytics";
import { formatIST } from "@/lib/date";
import { round2 } from "@/lib/utils";

export const DEFAULT_REPORT_COLUMN_KEYS = [
  "rollNo",
  "name",
  "originalScore",
  "violationMarks",
] as const;

export const OPTIONAL_REPORT_COLUMN_KEYS = [
  "finalScore",
  "violationCount",
  "violationReason",
  "submittedAtIst",
  "overrideReason",
] as const;

export const REPORT_COLUMN_KEYS = [
  ...DEFAULT_REPORT_COLUMN_KEYS,
  ...OPTIONAL_REPORT_COLUMN_KEYS,
] as const;

export type ReportColumnKey = (typeof REPORT_COLUMN_KEYS)[number];

export interface ReportColumnDef {
  key: ReportColumnKey;
  label: string;
  mandatory?: boolean;
  value: (row: MarkRow) => string | number;
}

function hasReportScoring(row: MarkRow): boolean {
  return Boolean(row.enableViolationScoring) || (row.violationDeduction ?? 0) > 0 || row.facultyAdjustedScore != null;
}

export const REPORT_COLUMNS: Record<ReportColumnKey, ReportColumnDef> = {
  rollNo: {
    key: "rollNo",
    label: "Roll Number",
    mandatory: true,
    value: (r) => r.rollNo?.trim() || "N/A",
  },
  name: { key: "name", label: "Name", value: (r) => r.studentName },
  originalScore: {
    key: "originalScore",
    label: "Original Marks",
    value: (r) => round2(r.originalScore ?? r.score),
  },
  violationMarks: {
    key: "violationMarks",
    label: "Violation Marks",
    // Report-only: blank unless violation scoring is enabled or a manual deduction exists.
    value: (r) => (hasReportScoring(r) ? round2(r.violationDeduction ?? 0) : ""),
  },
  finalScore: {
    key: "finalScore",
    label: "Final Score (Report)",
    value: (r) =>
      r.facultyAdjustedScore != null
        ? round2(r.facultyAdjustedScore)
        : hasReportScoring(r)
          ? round2(Math.max(0, (r.originalScore ?? r.score) - (r.violationDeduction ?? 0)))
          : round2(r.originalScore ?? r.score),
  },
  violationCount: {
    key: "violationCount",
    label: "Violation Count",
    value: (r) => r.violationCount ?? r.tabSwitchCount + (r.fullscreenExitCount ?? 0) + (r.extensionOrAiAlertCount ?? 0),
  },
  violationReason: {
    key: "violationReason",
    label: "Violation Reason",
    value: (r) => r.violationReason ?? "",
  },
  submittedAtIst: {
    key: "submittedAtIst",
    label: "Submitted At (IST)",
    value: (r) => formatIST(r.submittedAt, { hour: "2-digit", minute: "2-digit", hour12: true }),
  },
  overrideReason: {
    key: "overrideReason",
    label: "Override Reason",
    value: (r) => r.scoreOverrideReason ?? "",
  },
};

export function defaultReportColumns(): ReportColumnKey[] {
  return [...DEFAULT_REPORT_COLUMN_KEYS];
}

/** Ensures rollNo is first and mandatory, deduplicating the ordered key list. */
export function normalizeReportColumns(keys: string[] | null | undefined): ReportColumnKey[] {
  const valid = new Set<string>(REPORT_COLUMN_KEYS);
  const ordered: ReportColumnKey[] = ["rollNo"];
  for (const key of keys ?? []) {
    if (key !== "rollNo" && valid.has(key) && !ordered.includes(key as ReportColumnKey)) {
      ordered.push(key as ReportColumnKey);
    }
  }
  return ordered;
}

export function orderedReportColumns(keys: ReportColumnKey[]) {
  return normalizeReportColumns(keys).map((key) => REPORT_COLUMNS[key]);
}

export function reportTable(
  rows: MarkRow[],
  columns: Array<{ key: string; label: string; value: (r: MarkRow) => string | number }>
) {
  return {
    headers: columns.map((c) => c.label),
    values: rows.map((r) => columns.map((c) => c.value(r))),
  };
}
