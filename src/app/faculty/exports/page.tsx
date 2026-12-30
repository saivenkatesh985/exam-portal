"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText, Table2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, downloadFile } from "@/lib/api";
import {
  SCORING_MODES,
  defaultReportColumns,
  orderedReportColumns,
  reportTable,
  sanitizeColumnOrder,
  type ReportColumnKey,
  type ScoringMode,
} from "@/lib/report-columns";
import { PageHeader } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import { ExportButtons } from "../_components/export-buttons";
import { ReportColumnsPicker } from "@/components/report-columns-picker";
import type { FacultyExam, FacultyMarkRow } from "../_components/types";
import type { MarkRow } from "@/lib/analytics";

type ExportFormat = "csv" | "xlsx" | "pdf";

const FORMAT_CARDS: Array<{
  format: ExportFormat;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { format: "csv", title: "CSV", description: "Plain-text spreadsheet compatible with any tool", icon: Table2 },
  { format: "xlsx", title: "Excel Workbook", description: "Formatted .xlsx with marks and student details", icon: FileSpreadsheet },
  { format: "pdf", title: "PDF Report", description: "Print-ready marksheet with summary tables", icon: FileText },
];

export default function FacultyExportsPage() {
  const [userId, setUserId] = React.useState<string>("");
  const [exams, setExams] = React.useState<FacultyExam[]>([]);
  const [selectedExamId, setSelectedExamId] = React.useState("");
  const [rows, setRows] = React.useState<MarkRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<ExportFormat | null>(null);
  const [selectedColumns, setSelectedColumns] = React.useState<ReportColumnKey[]>(defaultReportColumns());
  const [columnsLoaded, setColumnsLoaded] = React.useState(false);
  const [scoringMode, setScoringMode] = React.useState<ScoringMode>("ORIGINAL");
  const [resultFilter, setResultFilter] = React.useState<"ALL" | "PASS" | "FAIL">("ALL");
  const [searchText, setSearchText] = React.useState("");
  const [sortBy, setSortBy] = React.useState("rollNo");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");

  const storageKey = React.useMemo(
    () => `mrdu:report-columns:${userId || "user"}:${selectedExamId || "all"}`,
    [userId, selectedExamId]
  );

  React.useEffect(() => {
    (async () => {
      try {
        const [examData, me] = await Promise.all([
          apiFetch<FacultyExam[]>("/api/exams"),
          apiFetch<{ user: { id: string } }>("/api/auth/me", { silent: true }),
        ]);
        setExams(examData);
        setUserId(me.user?.id ?? "");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load exams");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  React.useEffect(() => {
    setColumnsLoaded(false);
    try {
      const stored = localStorage.getItem(storageKey);
      setSelectedColumns(stored ? sanitizeColumnOrder(JSON.parse(stored) as string[]) : defaultReportColumns());
    } catch {
      setSelectedColumns(defaultReportColumns());
    } finally {
      setColumnsLoaded(true);
    }
  }, [storageKey]);

  const changeColumns = React.useCallback(
    (keys: ReportColumnKey[]) => {
      const normalized = sanitizeColumnOrder(keys);
      setSelectedColumns(normalized);
      try {
        localStorage.setItem(storageKey, JSON.stringify(normalized));
      } catch {
        // Storage unavailable — keep in-memory order.
      }
    },
    [storageKey]
  );

  const reportParams = React.useMemo(() => {
    const params = new URLSearchParams();
    if (selectedExamId) params.set("examId", selectedExamId);
    if (resultFilter !== "ALL") params.set("result", resultFilter);
    if (searchText.trim()) params.set("search", searchText.trim());
    params.set("sortBy", sortBy);
    params.set("sortDir", sortDir);
    return params;
  }, [selectedExamId, resultFilter, searchText, sortBy, sortDir]);

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiFetch<MarkRow[]>(`/api/marks?${reportParams.toString()}`);
        if (active) setRows(data as (FacultyMarkRow & MarkRow)[]);
      } catch (err) {
        if (active) toast.error(err instanceof Error ? err.message : "Failed to load marks");
      }
    })();
    return () => {
      active = false;
    };
  }, [reportParams]);

  const activeColumns = React.useMemo(() => orderedReportColumns(selectedColumns), [selectedColumns]);
  const table = React.useMemo(
    () => reportTable(rows.slice(0, 50), activeColumns, { scoringMode }),
    [rows, activeColumns, scoringMode]
  );

  async function download(format: ExportFormat) {
    if (selectedColumns.length === 0) {
      toast.error("Select at least one column to include in the report");
      return;
    }
    setBusy(format);
    try {
      const params = new URLSearchParams(reportParams.toString());
      params.set("format", format);
      params.set("fields", selectedColumns.join(","));
      params.set("scoringMode", scoringMode);
      await downloadFile(`/api/exports/marks?${params.toString()}`, `marks-${selectedExamId || "all"}.${format}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    } finally {
      setBusy(null);
    }
  }

  const selectedExam = exams.find((e) => e.id === selectedExamId);
  const passed = rows.filter((r) => r.isPassed).length;
  const flagged = rows.filter(
    (r) => r.tabSwitchCount > 0 || (r.fullscreenExitCount ?? 0) > 0 || r.autoSubmittedForViolation
  ).length;

  return (
    <div>
      <PageHeader
        title="Marksheets"
        description="Configure report columns and their order, then download student marks as CSV, Excel, or PDF."
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Filter &amp; Download</CardTitle>
          <CardDescription>Choose an exam to limit the exported records</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="export-exam">Exam</Label>
              <Select id="export-exam" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
                <option value="">All exams ({exams.length})</option>
                {exams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.title} · {exam.subject} ({exam._count?.attempts ?? 0} attempts)
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Quick download</Label>
              <ExportButtons
                examId={selectedExamId || undefined}
                fields={selectedColumns.join(",")}
                scoringMode={scoringMode}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="faculty-report-search">Search student / roll no</Label>
              <Input
                id="faculty-report-search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Roll No, name or email..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="faculty-report-result">Result filter</Label>
              <Select id="faculty-report-result" value={resultFilter} onChange={(e) => setResultFilter(e.target.value as "ALL" | "PASS" | "FAIL")}>
                <option value="ALL">All results</option>
                <option value="PASS">Pass only</option>
                <option value="FAIL">Fail only</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="faculty-report-sort">Sort by</Label>
              <Select id="faculty-report-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="rollNo">Roll No</option>
                <option value="studentName">Student Name</option>
                <option value="examTitle">Exam Title</option>
                <option value="marks">Marks</option>
                <option value="percentage">Percentage</option>
                <option value="submittedAt">Date Submitted</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="faculty-report-sort-dir">Sort order</Label>
              <Select id="faculty-report-sort-dir" value={sortDir} onChange={(e) => setSortDir(e.target.value as "asc" | "desc")}>
                <option value="asc">Ascending (A → Z / Low → High)</option>
                <option value="desc">Descending (Z → A / High → Low)</option>
              </Select>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <Label htmlFor="scoring-mode" className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Faculty Report Scoring Mode
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Controls Final Score (Report) in the table and all exports. Original Marks and student scorecards are never changed.
                </p>
              </div>
              <Select
                id="scoring-mode"
                value={scoringMode}
                onChange={(e) => setScoringMode(e.target.value as ScoringMode)}
                className="w-full sm:w-72"
              >
                {SCORING_MODES.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </Select>
            </div>
          </div>

          {columnsLoaded && <ReportColumnsPicker columns={selectedColumns} onChange={changeColumns} />}

          <div className="grid gap-3 md:grid-cols-3">
            {FORMAT_CARDS.map(({ format, title, description, icon: Icon }) => (
              <button
                key={format}
                type="button"
                disabled={busy !== null || selectedColumns.length === 0}
                onClick={() => void download(format)}
                className="flex items-start gap-3 rounded-lg border p-4 text-left transition hover:border-blue-400 hover:bg-blue-50/40 disabled:opacity-60"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    {title}
                    {busy === format && <Download className="h-3.5 w-3.5 animate-pulse text-blue-600" />}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Records in Scope</p>
          <p className="mt-1 text-2xl font-bold">{rows.length}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{selectedExam ? selectedExam.title : "All exams"}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Passed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{passed}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Integrity Flags</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{flagged}</p>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Marks Report</CardTitle>
          <CardDescription>
            First 50 records in the exact column order selected above — matching CSV, Excel &amp; PDF exports.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64" />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No marks to export"
              description="Marks will appear once submissions are recorded."
              icon={<FileSpreadsheet className="h-8 w-8" />}
            />
          ) : (
            <Table>
              <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                <tr>
                  {table.headers.map((header) => (
                    <th key={header} className="px-4 py-3 font-medium">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {table.values.map((values, idx) => (
                  <tr key={`${rows[idx].studentId}-${rows[idx].examId}-${idx}`} className="hover:bg-slate-50/50">
                    {values.map((value, colIdx) => (
                      <td key={colIdx} className="px-4 py-3 text-xs text-slate-800">
                        {value === "" ? "—" : String(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
