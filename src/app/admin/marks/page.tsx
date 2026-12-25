"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Search,
  RefreshCw,
  AlertTriangle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Award,
  Eye,
  Save,
  ShieldAlert,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDuration, gradeLetter } from "@/lib/utils";
import { PageHeader, StatusBadge, DateText } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildQuery,
  describeJson,
  type AttemptDetail,
  type ClassOption,
  type ExamRow,
  type MarkRow,
  type UserRow,
} from "@/app/admin/_shared";
import { AttemptBadges } from "@/app/faculty/_components/exam-policy-badges";

type SortKey = "studentName" | "examTitle" | "score" | "percentage" | "tabSwitchCount" | "timeTakenMinutes" | "submittedAt";

interface EditableRow {
  answerId: string;
  questionId: string;
  orderIndex: number;
  type: string;
  prompt: string;
  responseData: unknown;
  maxMarks: number;
  marksAwarded: number;
  teacherFeedback: string | null;
  isManuallyGraded: boolean;
}

export default function AdminMarksPage() {
  const [marks, setMarks] = React.useState<MarkRow[]>([]);
  const [exams, setExams] = React.useState<ExamRow[]>([]);
  const [classes, setClasses] = React.useState<ClassOption[]>([]);
  const [students, setStudents] = React.useState<UserRow[]>([]);

  const [examFilter, setExamFilter] = React.useState("");
  const [classFilter, setClassFilter] = React.useState("");
  const [studentFilter, setStudentFilter] = React.useState("");
  const [search, setSearch] = React.useState("");

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [sort, setSort] = React.useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "submittedAt",
    dir: "desc",
  });

  const [overrideTarget, setOverrideTarget] = React.useState<MarkRow | null>(null);
  const [detail, setDetail] = React.useState<AttemptDetail | null>(null);
  const [rows, setRows] = React.useState<EditableRow[]>([]);
  const [reason, setReason] = React.useState("");
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [canOverride, setCanOverride] = React.useState(false);

  React.useEffect(() => {
    void apiFetch<{ user: { adminLevel?: string | null } }>("/api/auth/me", { silent: true })
      .then((res) => setCanOverride(res.user?.adminLevel !== "CO_ADMIN"))
      .catch(() => setCanOverride(false));
  }, []);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = buildQuery({ examId: examFilter, classId: classFilter, studentId: studentFilter });
      const [markRows, examRows, classRows, studentResult] = await Promise.all([
        apiFetch<MarkRow[]>(`/api/marks${query}`),
        apiFetch<ExamRow[]>("/api/exams"),
        apiFetch<ClassOption[]>("/api/classes"),
        apiFetch<{ users: UserRow[] }>("/api/users?role=STUDENT"),
      ]);
      setMarks(markRows);
      setExams(examRows);
      setClasses(classRows);
      setStudents(studentResult.users);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load marks";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [examFilter, classFilter, studentFilter]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleSort = (key: SortKey) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  };

  const sortedMarks = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? marks.filter(
          (m) =>
            m.studentName.toLowerCase().includes(q) ||
            m.studentEmail.toLowerCase().includes(q) ||
            m.examTitle.toLowerCase().includes(q) ||
            m.subject.toLowerCase().includes(q) ||
            m.className.toLowerCase().includes(q)
        )
      : marks;
    return [...filtered].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      let cmp = 0;
      if (typeof av === "number" && typeof bv === "number") cmp = av - bv;
      else if (typeof av === "string" || typeof bv === "string") cmp = String(av ?? "").localeCompare(String(bv ?? ""));
      else cmp = new Date(av ?? 0).getTime() - new Date(bv ?? 0).getTime();
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [marks, search, sort]);

  const sortIcon = (key: SortKey) => {
    if (sort.key !== key) return <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 opacity-50" />;
    return sort.dir === "asc" ? <ArrowUp className="ml-1 inline h-3.5 w-3.5" /> : <ArrowDown className="ml-1 inline h-3.5 w-3.5" />;
  };

  const openOverride = async (row: MarkRow) => {
    if (!row.attemptId) {
      toast.error("No submitted attempt found for this student and exam");
      return;
    }
    setOverrideTarget(row);
    setDetail(null);
    setRows([]);
    setReason("");
    setDetailLoading(true);
    try {
      const attemptDetail = await apiFetch<AttemptDetail>(`/api/attempts/${row.attemptId}`);
      setDetail(attemptDetail);
      setRows(
        attemptDetail.breakdown.map((item) => ({
          answerId: item.answerId,
          questionId: item.questionId,
          orderIndex: item.orderIndex,
          type: item.type,
          prompt: item.prompt,
          responseData: item.responseData,
          maxMarks: item.marks,
          marksAwarded: item.marksAwarded,
          teacherFeedback: item.teacherFeedback,
          isManuallyGraded: item.isManuallyGraded,
        }))
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load attempt details");
      setOverrideTarget(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const updateRowMarks = (questionId: string, value: number) => {
    setRows((prev) => prev.map((r) => (r.questionId === questionId ? { ...r, marksAwarded: value } : r)));
  };

  const updateRowFeedback = (questionId: string, value: string) => {
    setRows((prev) => prev.map((r) => (r.questionId === questionId ? { ...r, teacherFeedback: value } : r)));
  };

  const submitOverride = async () => {
    if (!canOverride || !overrideTarget || !detail) return;
    const originalByQuestion = new Map(detail.breakdown.map((b) => [b.questionId, b]));
    const changed = rows.filter((r) => {
      const original = originalByQuestion.get(r.questionId);
      return (
        r.marksAwarded !== (original?.marksAwarded ?? 0) ||
        (r.teacherFeedback ?? "") !== (original?.teacherFeedback ?? "")
      );
    });
    if (changed.length === 0) {
      toast.error("Change at least one mark or feedback entry before submitting");
      return;
    }
    const invalid = changed.find((r) => !r.answerId || r.marksAwarded < 0 || r.marksAwarded > r.maxMarks);
    if (invalid) {
      toast.error(`Invalid marks for question ${invalid.orderIndex} (0–${invalid.maxMarks} allowed)`);
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/attempts/${detail.attempt.id}/grade`, {
        method: "PATCH",
        body: JSON.stringify({
          grades: changed.map((r) => ({
            answerId: r.answerId,
            marksAwarded: r.marksAwarded,
            ...(r.teacherFeedback !== null ? { teacherFeedback: r.teacherFeedback } : {}),
          })),
          reason: reason.trim() || null,
        }),
      });
      toast.success("Mark override saved and logged to the audit trail");
      setOverrideTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save override");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marks"
        description={canOverride
          ? "Inspect all submitted marks, filter by exam/class/student and adjust grading with optional audit remarks."
          : "Inspect all submitted marks and filter by exam, class or student."}
        actions={
          <Button variant="outline" onClick={() => void loadData()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search marks"
              className="pl-9"
              placeholder="Search student, exam or subject..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select aria-label="Filter by exam" className="lg:w-56" value={examFilter} onChange={(e) => setExamFilter(e.target.value)}>
            <option value="">All exams</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.title}
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by branch and section" className="lg:w-52" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">All branches &amp; sections</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.code})
              </option>
            ))}
          </Select>
          <Select aria-label="Filter by student" className="lg:w-48" value={studentFilter} onChange={(e) => setStudentFilter(e.target.value)}>
            <option value="">All students</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : error ? (
        <EmptyState title="Unable to load marks" description={error} icon={<AlertTriangle className="h-8 w-8" />} />
      ) : sortedMarks.length === 0 ? (
        <EmptyState title="No marks found" description="Try adjusting the filters or search term." icon={<Award className="h-8 w-8" />} />
      ) : (
        <Table>
          <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">
                <button type="button" onClick={() => toggleSort("studentName")}>Student{sortIcon("studentName")}</button>
              </th>
              <th className="px-4 py-3 font-medium">Branch &amp; Section</th>
              <th className="px-4 py-3 font-medium">
                <button type="button" onClick={() => toggleSort("examTitle")}>Exam{sortIcon("examTitle")}</button>
              </th>
              <th className="px-4 py-3 text-right font-medium">
                <button type="button" onClick={() => toggleSort("score")}>Score{sortIcon("score")}</button>
              </th>
              <th className="px-4 py-3 text-right font-medium">
                <button type="button" onClick={() => toggleSort("percentage")}>% / Grade{sortIcon("percentage")}</button>
              </th>
              <th className="px-4 py-3 font-medium">Result</th>
              <th className="px-4 py-3 text-right font-medium">
                <button type="button" onClick={() => toggleSort("tabSwitchCount")}>Tab Switches{sortIcon("tabSwitchCount")}</button>
              </th>
              <th className="px-4 py-3 text-right font-medium">
                <button type="button" onClick={() => toggleSort("timeTakenMinutes")}>Time{sortIcon("timeTakenMinutes")}</button>
              </th>
              <th className="px-4 py-3 font-medium">
                <button type="button" onClick={() => toggleSort("submittedAt")}>Submitted{sortIcon("submittedAt")}</button>
              </th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {sortedMarks.map((row, index) => (
              <tr key={`${row.examId}-${row.studentId}-${index}`} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{row.studentName}</p>
                  <p className="text-xs text-muted-foreground">{row.studentEmail}</p>
                </td>
                <td className="px-4 py-3 text-xs">{row.className || "—"}</td>
                <td className="px-4 py-3">
                  <p className="font-medium">{row.examTitle}</p>
                  <p className="text-xs text-muted-foreground">{row.subject}</p>
                  <AttemptBadges
                    className="mt-1"
                    attemptNumber={row.attemptNumber}
                    attemptCount={row.attemptCount}
                    maxAttempts={row.maxAttempts}
                    attemptScorePolicy={row.attemptScorePolicy}
                  />
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap font-medium">
                  {row.score}/{row.totalMarks}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <span className="font-medium">{row.percentage}%</span>{" "}
                  <Badge variant="outline">{gradeLetter(row.percentage)}</Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1">
                    <Badge variant={row.isPassed ? "success" : "danger"}>{row.isPassed ? "Pass" : "Fail"}</Badge>
                    <StatusBadge status={row.status} />
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <Badge variant={row.tabSwitchCount > 0 ? "warning" : "secondary"}>{row.tabSwitchCount}</Badge>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap text-xs text-muted-foreground">
                  {formatDuration(Math.round(row.timeTakenMinutes))}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                  <DateText value={row.submittedAt} withTime />
                </td>
                <td className="px-4 py-3 text-right">
                  {canOverride ? (
                    <Button variant="outline" size="sm" onClick={() => void openOverride(row)}>
                      <ShieldAlert className="h-3.5 w-3.5" /> Override Mark
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">View only</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <p className="text-xs text-muted-foreground">Showing {sortedMarks.length} of {marks.length} mark rows</p>

      {/* Override dialog — Primary Admin only */}
      {canOverride && (
      <Dialog open={Boolean(overrideTarget)} onOpenChange={(open) => !open && setOverrideTarget(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Override Mark</DialogTitle>
            <DialogDescription>
              {overrideTarget?.studentName} · {overrideTarget?.examTitle} — adjust awarded marks per question.
              All overrides are recorded in the audit log.
            </DialogDescription>
          </DialogHeader>

          {detailLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          ) : detail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-slate-50 p-3 text-sm sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Current score</p>
                  <p className="font-semibold">{detail.attempt.totalScore} / {detail.exam.totalMarks}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Pass marks</p>
                  <p className="font-semibold">{detail.exam.passMarks}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Result</p>
                  <Badge variant={detail.attempt.isPassed ? "success" : "danger"}>
                    {detail.attempt.isPassed ? "Passed" : "Failed"}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Tab switches</p>
                  <p className="font-semibold">{detail.attempt.tabSwitchCount}</p>
                </div>
              </div>

              <div className="max-h-[40vh] space-y-3 overflow-y-auto pr-1">
                {rows.map((row) => (
                  <div key={row.questionId} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">Q{row.orderIndex}</Badge>
                          <Badge variant="secondary">{row.type.replace(/_/g, " ")}</Badge>
                          {row.isManuallyGraded && <Badge variant="info">Manually graded</Badge>}
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-slate-900">{row.prompt}</p>
                        <p className="mt-1 flex items-start gap-1 text-xs text-muted-foreground">
                          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span className="break-all">Response: {describeJson(row.responseData)}</span>
                        </p>
                        {row.teacherFeedback && (
                          <p className="mt-1 text-xs text-slate-600">Feedback: {row.teacherFeedback}</p>
                        )}
                      </div>
                      <div className="w-32 shrink-0 space-y-1">
                        <Label htmlFor={`marks-q-${row.questionId}`} className="text-xs">
                          Marks (max {row.maxMarks})
                        </Label>
                        <Input
                          id={`marks-q-${row.questionId}`}
                          type="number"
                          min={0}
                          max={row.maxMarks}
                          step="0.5"
                          value={row.marksAwarded}
                          onChange={(e) => updateRowMarks(row.questionId, Number(e.target.value))}
                        />
                      </div>
                    </div>
                    <div className="mt-2 space-y-1">
                      <Label htmlFor={`feedback-q-${row.questionId}`} className="text-xs">
                        Teacher feedback (optional)
                      </Label>
                      <Input
                        id={`feedback-q-${row.questionId}`}
                        value={row.teacherFeedback ?? ""}
                        onChange={(e) => updateRowFeedback(row.questionId, e.target.value)}
                        placeholder="Add or update feedback..."
                      />
                    </div>
                  </div>
                ))}
                {rows.length === 0 && <EmptyState title="No questions found for this attempt" />}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="override-reason">Remarks / Reason for override (optional)</Label>
                <Textarea
                  id="override-reason"
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain why the awarded marks are being changed..."
                />
              </div>
            </div>
          ) : (
            <EmptyState title="Could not load attempt details" />
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOverrideTarget(null)}>
              Cancel
            </Button>
            <Button disabled={saving || detailLoading || !detail} onClick={() => void submitOverride()}>
              <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Override"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      )}
    </div>
  );
}
