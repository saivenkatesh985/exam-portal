"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Loader2,
  Maximize2,
  Save,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { cn, formatDate, round2 } from "@/lib/utils";
import { gradeQuestion, isManualReviewQuestion } from "@/lib/grading";
import { DateText, PageHeader, StatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, Skeleton, Table, Toggle } from "@/components/ui/misc";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExportButtons } from "../../../_components/export-buttons";
import { PromptWithBlanks } from "../../../_components/prompt-with-blanks";
import { AttemptBadges } from "../../../_components/exam-policy-badges";
import { StudentOverrideActions } from "../../../_components/student-override-actions";
import {
  asStringArray,
  formatResponse,
  formatStudentMeta,
  questionTypeLabel,
  type FacultyAnswer,
  type FacultyAttempt,
  type FacultyExam,
  type FacultyQuestion,
} from "../../../_components/types";

type GradeDraft = { marksAwarded: number; teacherFeedback: string };

type GradingAttempt = FacultyAttempt & {
  fullscreenExitCount?: number;
  autoSubmittedForViolation?: boolean;
  violationReason?: string | null;
};

function clampMarks(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return round2(Math.min(max, Math.max(0, value)));
}

function suggestedMarks(answer: FacultyAnswer, exam: FacultyExam | null): number {
  const q = answer.question;
  const result = gradeQuestion(
    {
      type: q.type,
      prompt: q.prompt,
      options: q.options,
      correctAnswer: q.correctAnswer,
      acceptedBlanks: q.acceptedBlanks,
      partialCredit: q.partialCredit,
      marks: q.marks,
      negativeMarks: q.negativeMarks,
    },
    answer.responseData,
    exam?.negativeMarkingEnabled ?? false
  );
  return clampMarks(result.marksAwarded, q.marks);
}

function manualAnswers(attempt: FacultyAttempt): FacultyAnswer[] {
  return attempt.answers
    .filter((a) => isManualReviewQuestion(a.question))
    .sort((a, b) => a.question.orderIndex - b.question.orderIndex);
}

function promptPreview(prompt: string) {
  return <PromptWithBlanks prompt={prompt} />;
}

export default function GradingPage() {
  const params = useParams<{ id: string }>();
  const examId = params.id;

  const [exam, setExam] = React.useState<FacultyExam | null>(null);
  const [attempts, setAttempts] = React.useState<GradingAttempt[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<"student" | "question">("student");
  const [selectedAttemptId, setSelectedAttemptId] = React.useState<string | null>(null);
  const [selectedQuestionId, setSelectedQuestionId] = React.useState<string | null>(null);
  const [showAllAnswers, setShowAllAnswers] = React.useState(false);
  const [drafts, setDrafts] = React.useState<Record<string, GradeDraft>>({});
  const [saving, setSaving] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [examData, submissionData] = await Promise.all([
        apiFetch<FacultyExam>(`/api/exams/${examId}`),
        apiFetch<GradingAttempt[]>(`/api/exams/${examId}/submissions`),
      ]);
      setExam(examData);
      setAttempts(submissionData);
      const requestedId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("attemptId") : null;
      setSelectedAttemptId((prev) => {
        if (prev && submissionData.some((a) => a.id === prev)) return prev;
        if (requestedId && submissionData.some((a) => a.id === requestedId)) return requestedId;
        return submissionData[0]?.id ?? null;
      });
      const nextDrafts: Record<string, GradeDraft> = {};
      for (const attempt of submissionData) {
        for (const answer of attempt.answers) {
          nextDrafts[answer.id] = {
            marksAwarded: clampMarks(Number(answer.marksAwarded) || 0, answer.question.marks),
            teacherFeedback: answer.teacherFeedback ?? "",
          };
        }
      }
      setDrafts(nextDrafts);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load grading queue";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [examId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const manualQuestionList = React.useMemo(() => {
    const map = new Map<string, FacultyQuestion>();
    for (const attempt of attempts) {
      for (const a of manualAnswers(attempt)) map.set(a.question.id, a.question);
    }
    return Array.from(map.values()).sort((a, b) => a.orderIndex - b.orderIndex);
  }, [attempts]);

  React.useEffect(() => {
    if (!selectedQuestionId && manualQuestionList.length) setSelectedQuestionId(manualQuestionList[0].id);
  }, [manualQuestionList, selectedQuestionId]);

  const attemptCountsByStudent = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const attempt of attempts) {
      counts.set(attempt.studentId, (counts.get(attempt.studentId) ?? 0) + 1);
    }
    return counts;
  }, [attempts]);

  const selectedAttempt = attempts.find((a) => a.id === selectedAttemptId) ?? null;
  const selectedQuestion = manualQuestionList.find((q) => q.id === selectedQuestionId) ?? null;
  const pendingReviews = attempts.filter((a) => a.status === "SUBMITTED").length;
  const integrityFlags = attempts.filter(
    (a) => (a.tabSwitchCount ?? 0) > 0 || (a.fullscreenExitCount ?? 0) > 0
  ).length;
  const autoViolationCount = attempts.filter((a) => a.autoSubmittedForViolation).length;

  function setDraft(answerId: string, patch: Partial<GradeDraft>) {
    setDrafts((prev) => {
      const current = prev[answerId] ?? { marksAwarded: 0, teacherFeedback: "" };
      return { ...prev, [answerId]: { ...current, ...patch } };
    });
  }

  async function submitGrades(attempt: FacultyAttempt, answerIds: string[], successMessage: string) {
    const grades = answerIds.map((id) => {
      const answer = attempt.answers.find((a) => a.id === id)!;
      const draft = drafts[id] ?? { marksAwarded: Number(answer.marksAwarded) || 0, teacherFeedback: "" };
      return {
        answerId: id,
        marksAwarded: clampMarks(draft.marksAwarded, answer.question.marks),
        teacherFeedback: draft.teacherFeedback.trim() || null,
        isCorrect: clampMarks(draft.marksAwarded, answer.question.marks) > 0,
      };
    });
    setSaving(attempt.id);
    try {
      await apiFetch(`/api/attempts/${attempt.id}/grade`, {
        method: "PATCH",
        body: JSON.stringify({ grades }),
      });
      toast.success(successMessage);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save grades");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Grading Queue"
        description={exam ? `${exam.title} · ${exam.subject}` : "Review and grade manual submissions"}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/faculty/exams/${examId}/analytics`}>
              <Button variant="outline" size="sm">Analytics</Button>
            </Link>
            <Link href={`/faculty/exams/${examId}/edit`}>
              <Button variant="outline" size="sm"><ArrowLeft className="h-3.5 w-3.5" /> Edit Exam</Button>
            </Link>
            <ExportButtons examId={examId} showLabel />
          </div>
        }
      />

      {error && (
        <Card className="mb-5 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
          </div>
        </Card>
      )}

      {integrityFlags > 0 && (
        <div className="mb-5 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">
              Integrity alert: {integrityFlags} attempt{integrityFlags === 1 ? "" : "s"} with tab switches or fullscreen exits detected
              {autoViolationCount > 0 && ` · ${autoViolationCount} auto-submitted for violation`}
            </p>
            <p className="mt-0.5 text-xs">
              Students who left the exam window or hit the violation limit are flagged below. Review their responses before finalizing grades.
            </p>
          </div>
        </div>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Submitted Attempts</p>
          <p className="mt-1 text-2xl font-bold">{attempts.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Pending Manual Review</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{pendingReviews}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Integrity Flags</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{integrityFlags}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase text-muted-foreground">Auto-Submitted (Violation)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{autoViolationCount}</p>
        </Card>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-12" />
          <Skeleton className="h-96" />
        </div>
      ) : attempts.length === 0 ? (
        <EmptyState
          title="No submissions to grade"
          description="Submitted student attempts will appear here once available."
          icon={<ClipboardCheck className="h-8 w-8" />}
        />
      ) : manualQuestionList.length === 0 ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">All questions are auto-graded</p>
              <p className="mt-0.5 text-xs">
                This exam has no manual-review questions, but you can inspect any student&apos;s full response sheet below.
              </p>
            </div>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Student Submissions</CardTitle>
              <CardDescription>{attempts.length} submitted attempt{attempts.length === 1 ? "" : "s"}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                    <th className="px-4 py-3 font-medium">Score</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Tab Switches</th>
                    <th className="px-4 py-3 font-medium">Fullscreen Exits</th>
                    <th className="px-4 py-3 font-medium">Violation</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 text-right font-medium">Responses</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {attempts.map((attempt) => {
                    const meta = formatStudentMeta(attempt.student);
                    return (
                      <tr key={attempt.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{attempt.student.name}</p>
                          <p className="text-xs text-muted-foreground">{attempt.student.email}</p>
                          <AttemptBadges
                            className="mt-1.5"
                            attemptNumber={attempt.attemptNumber}
                            extraMinutes={attempt.extraMinutes}
                            extraTimeNote={attempt.extraTimeNote}
                            attemptCount={attemptCountsByStudent.get(attempt.studentId)}
                            maxAttempts={exam?.maxAttempts}
                            attemptScorePolicy={exam?.attemptScorePolicy}
                          />
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{meta || "—"}</td>
                        <td className="px-4 py-3 font-medium tabular-nums">
                          {round2(attempt.totalScore)} / {exam?.totalMarks ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={attempt.isPassed ? "success" : "danger"}>{attempt.isPassed ? "Pass" : "Fail"}</Badge>
                            <StatusBadge status={attempt.status} />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={attempt.tabSwitchCount > 0 ? "danger" : "secondary"}>{attempt.tabSwitchCount}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={(attempt.fullscreenExitCount ?? 0) > 0 ? "danger" : "secondary"}>
                            {attempt.fullscreenExitCount ?? 0}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          {attempt.autoSubmittedForViolation ? (
                            <div className="space-y-1">
                              <Badge variant="danger" className="border-rose-300 bg-rose-100 text-rose-800">
                                <ShieldAlert className="mr-1 h-3 w-3" /> Auto-Submitted for Violation
                              </Badge>
                              {attempt.violationReason && (
                                <p className="max-w-[240px] text-[11px] text-rose-700">{attempt.violationReason}</p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          <DateText value={attempt.submittedAt} withTime />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-end gap-2">
                            <Link href={`/faculty/exams/${examId}/attempts/${attempt.id}`}>
                              <Button variant="outline" size="sm">
                                <Eye className="h-3.5 w-3.5" /> View Responses
                              </Button>
                            </Link>
                            <StudentOverrideActions
                              examId={examId}
                              studentId={attempt.student.id}
                              studentName={attempt.student.name}
                              onDone={load}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          <Tabs value={mode} onValueChange={(v) => setMode(v as "student" | "question")}>
            <TabsList>
              <TabsTrigger value="student"><Users className="mr-1.5 inline h-3.5 w-3.5" /> Student by Student</TabsTrigger>
              <TabsTrigger value="question"><ClipboardCheck className="mr-1.5 inline h-3.5 w-3.5" /> Question by Question</TabsTrigger>
            </TabsList>
          </Tabs>

          {mode === "student" && selectedAttempt && (
            <div className="mt-5 grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
              <Card className="h-fit">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Students</CardTitle>
                  <CardDescription>{attempts.length} attempts</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {attempts.map((attempt) => {
                    const pending = manualAnswers(attempt).filter((a) => !a.isManuallyGraded).length;
                    const meta = formatStudentMeta(attempt.student);
                    return (
                      <div
                        key={attempt.id}
                        className={`rounded-lg border p-3 transition ${
                          selectedAttemptId === attempt.id ? "border-blue-500 bg-blue-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedAttemptId(attempt.id)}
                          className="w-full text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold">{attempt.student.name}</span>
                            <StatusBadge status={attempt.status} />
                          </div>
                          <p className="mt-1 truncate text-xs text-muted-foreground">{attempt.student.email}</p>
                          {meta && <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">{meta}</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium tabular-nums">Score: {round2(attempt.totalScore)}</span>
                            {pending > 0 && <Badge variant="warning">{pending} to grade</Badge>}
                          </div>
                          <ViolationBadges attempt={attempt} />
                          <AttemptBadges
                            className="mt-1.5"
                            attemptNumber={attempt.attemptNumber}
                            extraMinutes={attempt.extraMinutes}
                            extraTimeNote={attempt.extraTimeNote}
                            attemptCount={attemptCountsByStudent.get(attempt.studentId)}
                            maxAttempts={exam?.maxAttempts}
                            attemptScorePolicy={exam?.attemptScorePolicy}
                          />
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Submitted <DateText value={attempt.submittedAt} withTime />
                          </p>
                        </button>
                        <div className="mt-2 space-y-2 border-t pt-2">
                          <Link href={`/faculty/exams/${examId}/attempts/${attempt.id}`}>
                            <Button variant="ghost" size="sm" className="h-7 w-full justify-center text-xs text-blue-700 hover:bg-blue-100/70">
                              <Eye className="h-3.5 w-3.5" /> View Responses
                            </Button>
                          </Link>
                          <StudentOverrideActions
                            examId={examId}
                            studentId={attempt.student.id}
                            studentName={attempt.student.name}
                            compact
                            onDone={load}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <div className="space-y-4">
                <Card>
                  <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                    <div>
                      <CardTitle>{selectedAttempt.student.name}</CardTitle>
                      <CardDescription>
                        {selectedAttempt.student.email}
                        {formatStudentMeta(selectedAttempt.student) ? ` · ${formatStudentMeta(selectedAttempt.student)}` : ""}
                        {" · Submitted "}
                        <DateText value={selectedAttempt.submittedAt} withTime />
                        {" · Start: "}
                        {formatDate(selectedAttempt.startedAt, true)}
                      </CardDescription>
                    </div>
                    <div className="flex flex-col items-start gap-2 lg:items-end">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={selectedAttempt.isPassed ? "success" : "danger"}>
                          {round2(selectedAttempt.totalScore)} / {exam?.totalMarks ?? "—"}
                        </Badge>
                        <StatusBadge status={selectedAttempt.status} />
                        <Link href={`/faculty/exams/${examId}/attempts/${selectedAttempt.id}`}>
                          <Button variant="outline" size="sm">
                            <Eye className="h-3.5 w-3.5" /> View Responses
                          </Button>
                        </Link>
                      </div>
                      <AttemptBadges
                        attemptNumber={selectedAttempt.attemptNumber}
                        extraMinutes={selectedAttempt.extraMinutes}
                        extraTimeNote={selectedAttempt.extraTimeNote}
                        attemptCount={attemptCountsByStudent.get(selectedAttempt.studentId)}
                        maxAttempts={exam?.maxAttempts}
                        attemptScorePolicy={exam?.attemptScorePolicy}
                      />
                      <StudentOverrideActions
                        examId={examId}
                        studentId={selectedAttempt.student.id}
                        studentName={selectedAttempt.student.name}
                        onDone={load}
                      />
                    </div>
                  </CardHeader>
                  {((selectedAttempt.tabSwitchCount ?? 0) > 0 ||
                    (selectedAttempt.fullscreenExitCount ?? 0) > 0 ||
                    selectedAttempt.autoSubmittedForViolation) && (
                    <CardContent className="pt-0">
                      <div
                        className={cn(
                          "flex items-start gap-2 rounded-md border p-3 text-xs",
                          selectedAttempt.autoSubmittedForViolation
                            ? "border-rose-300 bg-rose-50 text-rose-900"
                            : "border-amber-200 bg-amber-50 text-amber-900"
                        )}
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="space-y-1.5">
                          <p>
                            <strong>Integrity warning:</strong> Tab switches {selectedAttempt.tabSwitchCount ?? 0} ·
                            Fullscreen exits {selectedAttempt.fullscreenExitCount ?? 0}
                          </p>
                          {selectedAttempt.autoSubmittedForViolation && (
                            <div className="space-y-1">
                              <Badge variant="danger" className="border-rose-300 bg-rose-100 text-rose-800">
                                <ShieldAlert className="mr-1 h-3 w-3" /> Auto-Submitted for Violation
                              </Badge>
                              {selectedAttempt.violationReason && (
                                <p className="text-rose-800">{selectedAttempt.violationReason}</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  )}
                </Card>

                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">
                    {showAllAnswers ? "All answers" : "Manual-review answers"}
                    {" ("}
                    {(showAllAnswers ? selectedAttempt.answers : manualAnswers(selectedAttempt)).length}
                    {")"}
                  </p>
                  <Toggle
                    label="Show all answers"
                    checked={showAllAnswers}
                    onCheckedChange={setShowAllAnswers}
                  />
                </div>

                {(showAllAnswers ? selectedAttempt.answers : manualAnswers(selectedAttempt))
                  .slice()
                  .sort((a, b) => a.question.orderIndex - b.question.orderIndex)
                  .map((answer) => (
                    <AnswerGradeCard
                      key={answer.id}
                      answer={answer}
                      exam={exam}
                      draft={drafts[answer.id]}
                      onDraftChange={(patch) => setDraft(answer.id, patch)}
                    />
                  ))}

                <Card className="sticky bottom-3 border-blue-200 bg-blue-50/40 shadow-md">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <p className="text-xs text-muted-foreground">
                      Submits all manual-review grades for {selectedAttempt.student.name} and finalizes their status.
                    </p>
                    <Button
                      disabled={saving === selectedAttempt.id}
                      onClick={() =>
                        void submitGrades(
                          selectedAttempt,
                          manualAnswers(selectedAttempt).map((a) => a.id),
                          "Grades submitted"
                        )
                      }
                    >
                      {saving === selectedAttempt.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      Mark as Graded
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {mode === "question" && selectedQuestion && (
            <div className="mt-5 space-y-4">
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Grade by Question</CardTitle>
                      <CardDescription>Select a question to see every student&apos;s response side by side</CardDescription>
                    </div>
                    <Select
                      className="max-w-sm"
                      value={selectedQuestion.id}
                      onChange={(e) => setSelectedQuestionId(e.target.value)}
                    >
                      {manualQuestionList.map((q) => (
                        <option key={q.id} value={q.id}>Q{q.orderIndex + 1} · {questionTypeLabel(q.type)} · {q.marks} marks</option>
                      ))}
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="rounded-lg border bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="info">{questionTypeLabel(selectedQuestion.type)}</Badge>
                    <Badge variant="outline">{selectedQuestion.marks} marks</Badge>
                    <Badge variant="secondary">{selectedQuestion.difficulty}</Badge>
                  </div>
                  <p className="mt-2 text-sm font-medium text-slate-900">{promptPreview(selectedQuestion.prompt)}</p>
                  {selectedQuestion.explanation && (
                    <p className="mt-2 text-xs text-muted-foreground">Expected guidance: {selectedQuestion.explanation}</p>
                  )}
                </CardContent>
              </Card>

              {attempts.map((attempt, index) => {
                const answer = attempt.answers.find((a) => a.question.id === selectedQuestion.id);
                if (!answer) return null;
                return (
                  <div key={attempt.id} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <div>
                        <p className="text-sm font-semibold">
                          {index + 1}. {attempt.student.name}
                          <span className="ml-2 text-xs font-normal text-muted-foreground">{attempt.student.email}</span>
                        </p>
                        <AttemptBadges
                          className="mt-1"
                          attemptNumber={attempt.attemptNumber}
                          extraMinutes={attempt.extraMinutes}
                          extraTimeNote={attempt.extraTimeNote}
                          attemptCount={attemptCountsByStudent.get(attempt.studentId)}
                          maxAttempts={exam?.maxAttempts}
                          attemptScorePolicy={exam?.attemptScorePolicy}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StudentOverrideActions
                          examId={examId}
                          studentId={attempt.student.id}
                          studentName={attempt.student.name}
                          onDone={load}
                        />
                        <StatusBadge status={attempt.status} />
                        <Link href={`/faculty/exams/${examId}/attempts/${attempt.id}`}>
                          <Button variant="outline" size="sm">
                            <Eye className="h-3.5 w-3.5" /> View Responses
                          </Button>
                        </Link>
                      </div>
                      <ViolationBadges attempt={attempt} className="w-full" />
                    </div>
                    <AnswerGradeCard
                      answer={answer}
                      exam={exam}
                      draft={drafts[answer.id]}
                      onDraftChange={(patch) => setDraft(answer.id, patch)}
                      footer={
                        <Button
                          size="sm"
                          disabled={saving === attempt.id}
                          onClick={() => void submitGrades(attempt, [answer.id], "Grade saved")}
                        >
                          {saving === attempt.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                          Save Grade
                        </Button>
                      }
                    />
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ViolationBadges({ attempt, className }: { attempt: GradingAttempt; className?: string }) {
  const tabSwitches = attempt.tabSwitchCount ?? 0;
  const fullscreenExits = attempt.fullscreenExitCount ?? 0;
  const autoSubmitted = Boolean(attempt.autoSubmittedForViolation);
  if (tabSwitches === 0 && fullscreenExits === 0 && !autoSubmitted) return null;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={tabSwitches > 0 ? "danger" : "secondary"}>
          <AlertTriangle className="mr-1 h-3 w-3" /> Tab switches {tabSwitches}
        </Badge>
        <Badge variant={fullscreenExits > 0 ? "danger" : "secondary"}>
          <Maximize2 className="mr-1 h-3 w-3" /> Fullscreen exits {fullscreenExits}
        </Badge>
        {autoSubmitted && (
          <Badge variant="danger" className="border-rose-300 bg-rose-100 text-rose-800">
            <ShieldAlert className="mr-1 h-3 w-3" /> Auto-Submitted for Violation
          </Badge>
        )}
      </div>
      {autoSubmitted && attempt.violationReason && (
        <p className="text-[11px] text-rose-700">{attempt.violationReason}</p>
      )}
    </div>
  );
}

function AnswerGradeCard({
  answer,
  exam,
  draft,
  onDraftChange,
  footer,
}: {
  answer: FacultyAnswer;
  exam: FacultyExam | null;
  draft?: GradeDraft;
  onDraftChange: (patch: Partial<GradeDraft>) => void;
  footer?: React.ReactNode;
}) {
  const q = answer.question;
  const current = draft ?? { marksAwarded: Number(answer.marksAwarded) || 0, teacherFeedback: answer.teacherFeedback ?? "" };
  const suggestion = suggestedMarks(answer, exam);
  const keywords = q.type === "SHORT_ANSWER" ? asStringArray(q.correctAnswer) : [];
  const isManual = isManualReviewQuestion(q);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">Q{q.orderIndex + 1}</span>
            <Badge variant="info">{questionTypeLabel(q.type)}</Badge>
            {isManual ? <Badge variant="warning">Manual Review</Badge> : <Badge variant="success">Auto-graded</Badge>}
            {answer.isManuallyGraded && <Badge variant="success">Graded</Badge>}
          </div>
          <span className="text-xs font-medium text-muted-foreground">Max: {q.marks} marks</span>
        </div>
        <CardDescription className="mt-2 text-sm text-slate-800">{promptPreview(q.prompt)}</CardDescription>
        {q.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={q.imageUrl} alt={`Question ${q.orderIndex + 1}`} className="mt-2 max-h-40 rounded-md border object-contain" />
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Student Response</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{formatResponse(q, answer.responseData)}</p>
        </div>

        {keywords.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Auto-grade keywords: <span className="font-medium text-slate-700">{keywords.join(", ")}</span>
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div className="space-y-2">
            <Label htmlFor={`marks-${answer.id}`}>Marks Awarded</Label>
            <div className="flex items-center gap-2">
              <Input
                id={`marks-${answer.id}`}
                type="number"
                min={0}
                max={q.marks}
                step={0.5}
                value={current.marksAwarded}
                onChange={(e) => onDraftChange({ marksAwarded: clampMarks(Number(e.target.value), q.marks) })}
                onBlur={() => onDraftChange({ marksAwarded: clampMarks(Number(current.marksAwarded), q.marks) })}
              />
              <span className="text-xs text-muted-foreground">/ {q.marks}</span>
            </div>
            <button
              type="button"
              className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              onClick={() => onDraftChange({ marksAwarded: suggestion })}
            >
              <Sparkles className="h-3 w-3" /> Use suggestion ({suggestion})
            </button>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`feedback-${answer.id}`}>Teacher Feedback</Label>
            <Textarea
              id={`feedback-${answer.id}`}
              rows={2}
              value={current.teacherFeedback}
              onChange={(e) => onDraftChange({ teacherFeedback: e.target.value })}
              placeholder="Optional feedback for the student…"
            />
          </div>
        </div>
        {footer && <div className="flex justify-end border-t pt-3">{footer}</div>}
      </CardContent>
    </Card>
  );
}
