"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText, Maximize2, ShieldAlert, Table2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, downloadFile } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { PageHeader, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import { ExportButtons } from "../_components/export-buttons";
import { MarksColumnSelector } from "@/components/marks-column-selector";
import { ESSENTIAL_COLUMN_KEYS } from "@/lib/exports";
import type { FacultyExam, FacultyMarkRow } from "../_components/types";

type ExportFormat = "csv" | "xlsx" | "pdf";

type MarkRow = FacultyMarkRow & {
  fullscreenExitCount?: number;
  autoSubmittedForViolation?: boolean;
  violationReason?: string | null;
};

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
  const [exams, setExams] = React.useState<FacultyExam[]>([]);
  const [selectedExamId, setSelectedExamId] = React.useState("");
  const [rows, setRows] = React.useState<MarkRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<ExportFormat | null>(null);
  const [selectedFields, setSelectedFields] = React.useState<string[]>(ESSENTIAL_COLUMN_KEYS);
  const [resultFilter, setResultFilter] = React.useState<"ALL" | "PASS" | "FAIL">("ALL");
  const [searchText, setSearchText] = React.useState("");
  const [sortBy, setSortBy] = React.useState("rollNo");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");

  React.useEffect(() => {
    (async () => {
      try {
        setExams(await apiFetch<FacultyExam[]>("/api/exams"));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load exams");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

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
        if (active) setRows(data);
      } catch (err) {
        if (active) toast.error(err instanceof Error ? err.message : "Failed to load marks");
      }
    })();
    return () => {
      active = false;
    };
  }, [reportParams]);

  async function download(format: ExportFormat) {
    if (selectedFields.length === 0) {
      toast.error("Select at least one column to include in the report");
      return;
    }
    setBusy(format);
    try {
      const params = new URLSearchParams(reportParams.toString());
      params.set("format", format);
      params.set("fields", selectedFields.join(","));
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
        description="Download student marks as CSV, Excel, or PDF — for all exams or a specific exam."
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Filter & Download</CardTitle>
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
                fields={selectedFields.join(",")}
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

          <MarksColumnSelector selected={selectedFields} onChange={setSelectedFields} />

          <div className="grid gap-3 md:grid-cols-3">
            {FORMAT_CARDS.map(({ format, title, description, icon: Icon }) => (
              <button
                key={format}
                type="button"
                disabled={busy !== null || selectedFields.length === 0}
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

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            <span className="font-medium">Integrity columns included in every CSV, Excel &amp; PDF export:</span>
            <Badge variant="warning">Tab Switches</Badge>
            <Badge variant="warning"><Maximize2 className="mr-1 h-3 w-3" /> Fullscreen Exits</Badge>
            <Badge variant="danger">Auto-Submitted (Violation)</Badge>
            <Badge variant="outline">Violation Reason</Badge>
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
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-amber-600">
            {flagged} <ShieldAlert className="h-5 w-5" />
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Marks Preview</CardTitle>
          <CardDescription>First 50 records matching the selected filter</CardDescription>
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
                  <th className="px-4 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Exam</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">%</th>
                  <th className="px-4 py-3 font-medium">Result</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Tab Switches</th>
                  <th className="px-4 py-3 font-medium">Fullscreen Exits</th>
                  <th className="px-4 py-3 font-medium">Auto-Submitted (Violation)</th>
                  <th className="px-4 py-3 font-medium">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.slice(0, 50).map((row, idx) => (
                  <tr key={`${row.studentId}-${row.examId}-${idx}`} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{row.studentName}</p>
                      <p className="text-xs text-muted-foreground">{row.studentEmail}</p>
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      <p className="truncate text-sm">{row.examTitle}</p>
                      <p className="text-xs text-muted-foreground">{row.subject}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{row.score} / {row.totalMarks}</td>
                    <td className="px-4 py-3 tabular-nums">{row.percentage}%</td>
                    <td className="px-4 py-3">
                      <Badge variant={row.isPassed ? "success" : "danger"}>{row.isPassed ? "Pass" : "Fail"}</Badge>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                    <td className="px-4 py-3">
                      <Badge variant={row.tabSwitchCount > 0 ? "danger" : "secondary"}>{row.tabSwitchCount}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={(row.fullscreenExitCount ?? 0) > 0 ? "danger" : "secondary"}>
                        {row.fullscreenExitCount ?? 0}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {row.autoSubmittedForViolation ? (
                        <div className="space-y-1">
                          <Badge variant="danger" className="border-rose-300 bg-rose-100 text-rose-800">
                            <ShieldAlert className="mr-1 h-3 w-3" /> Yes
                          </Badge>
                          {row.violationReason && (
                            <p className="max-w-[220px] text-[11px] text-rose-700">{row.violationReason}</p>
                          )}
                        </div>
                      ) : (
                        <Badge variant="secondary">No</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(row.submittedAt, true)}</td>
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
