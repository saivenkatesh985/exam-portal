"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Table as TableIcon,
  AlertTriangle,
  RefreshCw,
  Filter,
} from "lucide-react";
import { apiFetch, downloadFile } from "@/lib/api";
import { formatDuration, gradeLetter } from "@/lib/utils";
import { PageHeader, StatusBadge, DateText } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import { buildQuery, type ClassOption, type ExamRow, type MarkRow, type UserRow } from "@/app/admin/_shared";
import { MarksColumnSelector } from "@/components/marks-column-selector";
import { ESSENTIAL_COLUMN_KEYS } from "@/lib/exports";

type ExportScope = "all" | "class" | "exam" | "student";
type ExportFormat = "csv" | "xlsx" | "pdf";

const formatButtons: Array<{ format: ExportFormat; label: string; icon: React.ReactNode; filename: string }> = [
  { format: "csv", label: "Download CSV", icon: <TableIcon className="h-4 w-4" />, filename: "marks.csv" },
  { format: "xlsx", label: "Download Excel", icon: <FileSpreadsheet className="h-4 w-4" />, filename: "marks.xlsx" },
  { format: "pdf", label: "Download PDF", icon: <FileText className="h-4 w-4" />, filename: "marks.pdf" },
];

export default function AdminExportsPage() {
  const [scope, setScope] = React.useState<ExportScope>("all");
  const [classId, setClassId] = React.useState("");
  const [examId, setExamId] = React.useState("");
  const [studentId, setStudentId] = React.useState("");

  const [classes, setClasses] = React.useState<ClassOption[]>([]);
  const [exams, setExams] = React.useState<ExamRow[]>([]);
  const [students, setStudents] = React.useState<UserRow[]>([]);
  const [preview, setPreview] = React.useState<MarkRow[]>([]);
  const [loadingOptions, setLoadingOptions] = React.useState(true);
  const [loadingPreview, setLoadingPreview] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState<ExportFormat | null>(null);
  const [selectedFields, setSelectedFields] = React.useState<string[]>(ESSENTIAL_COLUMN_KEYS);
  const [resultFilter, setResultFilter] = React.useState<"ALL" | "PASS" | "FAIL">("ALL");
  const [searchText, setSearchText] = React.useState("");
  const [sortBy, setSortBy] = React.useState("rollNo");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");

  const filters = React.useMemo(() => {
    if (scope === "class") return { classId: classId || undefined };
    if (scope === "exam") return { examId: examId || undefined };
    if (scope === "student") return { studentId: studentId || undefined };
    return {};
  }, [scope, classId, examId, studentId]);

  const filterReady = scope === "all" || Boolean(filters.classId || filters.examId || filters.studentId);
  const reportParams = {
    ...filters,
    result: resultFilter,
    search: searchText.trim() || undefined,
    sortBy,
    sortDir,
  };
  const query = buildQuery(reportParams);

  const loadOptions = React.useCallback(async () => {
    setLoadingOptions(true);
    try {
      const [classRows, examRows, studentResult] = await Promise.all([
        apiFetch<ClassOption[]>("/api/classes"),
        apiFetch<ExamRow[]>("/api/exams"),
        apiFetch<{ users: UserRow[] }>("/api/users?role=STUDENT"),
      ]);
      setClasses(classRows);
      setExams(examRows);
      setStudents(studentResult.users);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load export options");
    } finally {
      setLoadingOptions(false);
    }
  }, []);

  React.useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const loadPreview = React.useCallback(async () => {
    if (!filterReady) {
      setPreview([]);
      setLoadingPreview(false);
      return;
    }
    setLoadingPreview(true);
    setError(null);
    try {
      setPreview(await apiFetch<MarkRow[]>(`/api/marks${query}`));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load preview";
      setError(message);
      toast.error(message);
    } finally {
      setLoadingPreview(false);
    }
  }, [filterReady, query]);

  React.useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const handleDownload = async (format: ExportFormat, filename: string) => {
    if (!filterReady) {
      toast.error("Select a filter value before downloading");
      return;
    }
    if (selectedFields.length === 0) {
      toast.error("Select at least one column to include in the report");
      return;
    }
    setDownloading(format);
    try {
      await downloadFile(
        `/api/exports/marks?${buildQuery({ format, ...reportParams, fields: selectedFields.join(",") })}`,
        filename
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Download Center"
        description="Export mark sheets in CSV, Excel or PDF format for a class, exam or individual student."
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">Select Export Scope</CardTitle>
          </div>
          <CardDescription>Choose the record set, then pick your preferred format.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                { value: "all", label: "All Records" },
                { value: "class", label: "By Class" },
                { value: "exam", label: "By Exam" },
                { value: "student", label: "Individual Student" },
              ] as Array<{ value: ExportScope; label: string }>
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setScope(option.value)}
                className={`rounded-lg border p-3 text-left text-sm font-medium transition-colors ${
                  scope === option.value
                    ? "border-primary bg-blue-50 text-primary"
                    : "bg-card hover:bg-secondary"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {loadingOptions ? (
            <Skeleton className="h-10 w-full max-w-md" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {scope === "class" && (
                <div className="space-y-1.5">
                  <Label htmlFor="export-class">Select class</Label>
                  <Select id="export-class" value={classId} onChange={(e) => setClassId(e.target.value)}>
                    <option value="">Choose a class...</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code})
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              {scope === "exam" && (
                <div className="space-y-1.5">
                  <Label htmlFor="export-exam">Select exam</Label>
                  <Select id="export-exam" value={examId} onChange={(e) => setExamId(e.target.value)}>
                    <option value="">Choose an exam...</option>
                    {exams.map((exam) => (
                      <option key={exam.id} value={exam.id}>
                        {exam.title} ({exam.subject})
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              {scope === "student" && (
                <div className="space-y-1.5">
                  <Label htmlFor="export-student">Select student</Label>
                  <Select id="export-student" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                    <option value="">Choose a student...</option>
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.name} ({student.email})
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="report-search">Search student / roll no</Label>
              <Input
                id="report-search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Roll No, name or email..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-result">Result filter</Label>
              <Select id="report-result" value={resultFilter} onChange={(e) => setResultFilter(e.target.value as "ALL" | "PASS" | "FAIL")}>
                <option value="ALL">All results</option>
                <option value="PASS">Pass only</option>
                <option value="FAIL">Fail only</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-sort">Sort by</Label>
              <Select id="report-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="rollNo">Roll No</option>
                <option value="studentName">Student Name</option>
                <option value="examTitle">Exam Title</option>
                <option value="marks">Marks</option>
                <option value="percentage">Percentage</option>
                <option value="submittedAt">Date Submitted</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-sort-dir">Sort order</Label>
              <Select id="report-sort-dir" value={sortDir} onChange={(e) => setSortDir(e.target.value as "asc" | "desc")}>
                <option value="asc">Ascending (A → Z / Low → High)</option>
                <option value="desc">Descending (Z → A / High → Low)</option>
              </Select>
            </div>
          </div>

          <MarksColumnSelector selected={selectedFields} onChange={setSelectedFields} />

          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            {formatButtons.map((item) => (
              <Button
                key={item.format}
                disabled={!filterReady || downloading !== null || selectedFields.length === 0}
                onClick={() => void handleDownload(item.format, item.filename)}
              >
                {item.icon}
                {downloading === item.format ? "Preparing..." : item.label}
              </Button>
            ))}
            <Badge variant="secondary" className="ml-auto">
              {loadingPreview ? "Counting..." : `${preview.length} matching records`}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Preview</h2>
          <Button variant="ghost" size="sm" onClick={() => void loadPreview()}>
            <RefreshCw className="h-4 w-4" /> Refresh preview
          </Button>
        </div>

        {loadingPreview ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : error ? (
          <EmptyState title="Unable to load preview" description={error} icon={<AlertTriangle className="h-8 w-8" />} />
        ) : !filterReady ? (
          <EmptyState title="Select a filter value" description="Choose a class, exam or student to preview and download records." icon={<Download className="h-8 w-8" />} />
        ) : preview.length === 0 ? (
          <EmptyState title="No matching records" description="There are no submitted marks for the selected scope." icon={<Download className="h-8 w-8" />} />
        ) : (
          <Table>
            <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Exam</th>
                <th className="px-4 py-3 text-right font-medium">Score</th>
                <th className="px-4 py-3 text-right font-medium">Percentage</th>
                <th className="px-4 py-3 font-medium">Grade</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 text-right font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {preview.map((row, index) => (
                <tr key={`${row.examId}-${row.studentId}-${index}`} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.studentName}</p>
                    <p className="text-xs text-muted-foreground">{row.studentEmail}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">{row.className || "—"}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{row.examTitle}</p>
                    <p className="text-xs text-muted-foreground">{row.subject}</p>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{row.score}/{row.totalMarks}</td>
                  <td className="px-4 py-3 text-right">{row.percentage}%</td>
                  <td className="px-4 py-3"><Badge variant="outline">{gradeLetter(row.percentage)}</Badge></td>
                  <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-xs text-muted-foreground">
                    {formatDuration(Math.round(row.timeTakenMinutes))}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                    <DateText value={row.submittedAt} withTime />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </div>
  );
}
