"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  Clock3,
  FilePenLine,
  FileText,
  GraduationCap,
  Info,
  Maximize2,
  MessageSquareText,
  Printer,
  ShieldAlert,
  User2,
  X,
  XCircle,
} from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api";
import { cn, formatDate, gradeLetter, round2 } from "@/lib/utils";
import { DateText, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { PromptWithBlanks } from "../../../../_components/prompt-with-blanks";
import { ScorePanel } from "./score-panel";
import {
  asMatchingOptions,
  asNumberArray,
  asStringArray,
  asStringMatrix,
  formatExpectedAnswer,
  formatResponse,
  formatStudentMeta,
  questionTypeLabel,
  type AttemptResponseItem,
  type ExamAttemptResponseSheet,
} from "../../../../_components/types";

type FilterMode = "all" | "incorrect" | "pending" | "review";

type ResponseSheet = ExamAttemptResponseSheet & {
  attempt: ExamAttemptResponseSheet["attempt"] & {
    attemptNumber?: number;
    extraMinutes?: number;
    extraTimeNote?: string | null;
    fullscreenExitCount?: number;
    extensionOrAiAlertCount?: number;
    autoSubmittedForViolation?: boolean;
    violationReason?: string | null;
    violationLogJson?: string | null;
    originalScore?: number | null;
    violationDeduction?: number | null;
    facultyAdjustedScore?: number | null;
    scoreOverrideReason?: string | null;
    scoreOverriddenAt?: string | null;
  };
  exam: ExamAttemptResponseSheet["exam"] & {
    autoSubmitOnViolation?: boolean;
    maxViolations?: number;
    enableViolationScoring?: boolean;
    violationPenaltyPoints?: number;
  };
};

function formatTimeTaken(startedAt: string, submittedAt: string | null): string {
  if (!submittedAt) return "In progress";
  const ms = new Date(submittedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export default function FacultyAttemptResponsePage() {
  const params = useParams<{ id: string; attemptId: string }>();
  const examId = params.id;
  const attemptId = params.attemptId;

  const [data, setData] = React.useState<ResponseSheet | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [statusCode, setStatusCode] = React.useState<number | null>(null);
  const [filter, setFilter] = React.useState<FilterMode>("all");

  const loadSheet = React.useCallback(async (active: () => boolean) => {
    setLoading(true);
    setError(null);
    setStatusCode(null);
    try {
      const res = await apiFetch<ResponseSheet>(`/api/exams/${examId}/attempts/${attemptId}`, { silent: true });
      if (active()) setData(res);
    } catch (err: unknown) {
      if (!active()) return;
      setStatusCode(err instanceof ApiClientError ? err.status : null);
      setError(err instanceof Error ? err.message : "Could not load student response sheet");
    } finally {
      if (active()) setLoading(false);
    }
  }, [examId, attemptId]);

  React.useEffect(() => {
    let active = true;
    void loadSheet(() => active);
    return () => {
      active = false;
    };
  }, [loadSheet]);

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-32 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <EmptyState
          title={statusCode === 403 ? "Access denied" : "Response sheet unavailable"}
          description={error ?? "Could not find this student attempt."}
          icon={<ShieldAlert className="h-9 w-9 text-rose-500" />}
        />
        <div className="flex justify-center gap-2">
          <Link href={`/faculty/exams/${examId}/grading`}>
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" /> Back to Grading Queue
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const { student, attempt, exam, questions } = data;
  const percentage = exam.totalMarks > 0 ? round2((attempt.totalScore / exam.totalMarks) * 100) : 0;
  const studentMeta = formatStudentMeta(student);

  const incorrectCount = questions.filter((q) => q.isCorrect === false).length;
  const pendingCount = questions.filter((q) => q.isCorrect === null && !q.isManuallyGraded).length;
  const reviewCount = questions.filter((q) => q.markedForReview).length;

  const visibleQuestions = questions.filter((q) => {
    if (filter === "incorrect") return q.isCorrect === false;
    if (filter === "pending") return q.isCorrect === null && !q.isManuallyGraded;
    if (filter === "review") return q.markedForReview;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Reference-matching light emerald/slate hero header */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 text-slate-800 shadow-xs print:rounded-none print:border-b print:p-0 print:pb-4 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2 print:hidden">
              <Link
                href={`/faculty/exams/${examId}/grading`}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Grading Queue
              </Link>
              <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                {exam.subject}
              </Badge>
              <Badge variant="secondary" className="bg-slate-100 text-slate-600">
                Read-Only Response Sheet
              </Badge>
              {attempt.autoSubmittedForViolation && (
                <Badge className="border-rose-300 bg-rose-100 text-rose-800 print:bg-rose-50">
                  <ShieldAlert className="mr-1 h-3 w-3" /> Auto-Submitted for Violation
                </Badge>
              )}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 print:text-xl">{exam.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-500 print:text-slate-700">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 print:text-slate-900">
                <User2 className="h-4 w-4 text-slate-400" /> {student.name}
              </span>
              <span className="text-xs">{student.email}</span>
              {studentMeta && (
                <span className="rounded-lg bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200">
                  {studentMeta}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4" /> Print / Export
            </Button>
            {attempt.status !== "IN_PROGRESS" && (
              <Link href={`/faculty/exams/${examId}/grading?attemptId=${attempt.id}`}>
                <Button size="sm" className="rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800">
                  <FilePenLine className="h-4 w-4" /> Edit Marks / Grade
                </Button>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Student Detail Strip */}
      <Card className="grid gap-4 p-4 text-xs sm:grid-cols-2 lg:grid-cols-6">
        <DetailCell label="Student Name" value={student.name} />
        <DetailCell label="Roll No" value={student.rollNo || "—"} />
        <DetailCell label="Branch" value={student.studentClass || "—"} />
        <DetailCell label="Year" value={student.year || "—"} />
        <DetailCell label="Semester" value={student.semester || "—"} />
        <DetailCell label="Section" value={student.section || "—"} />
      </Card>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard
          label="Original Score"
          value={`${round2(attempt.originalScore ?? attempt.totalScore)} / ${exam.totalMarks}`}
          hint={`Pass marks: ${exam.passMarks}`}
          icon={<Award className="h-4 w-4" />}
          tone="blue"
        />
        <SummaryCard
          label="Percentage"
          value={`${percentage}%`}
          hint={`Grade ${gradeLetter(percentage)}`}
          icon={<GraduationCap className="h-4 w-4" />}
          tone={attempt.isPassed ? "emerald" : "rose"}
        />
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Status & Result</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant={attempt.isPassed ? "success" : "danger"}>
              {attempt.status === "IN_PROGRESS" ? "Active" : attempt.isPassed ? "Pass" : "Fail"}
            </Badge>
            <StatusBadge status={attempt.status} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{questions.length} total questions</p>
        </Card>
        <SummaryCard
          label="Time Taken"
          value={formatTimeTaken(attempt.startedAt, attempt.submittedAt)}
          hint={`Started ${formatDate(attempt.startedAt, true)}`}
          icon={<Clock3 className="h-4 w-4" />}
          tone="slate"
        />
        <Card className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Integrity</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant={attempt.tabSwitchCount > 0 ? "danger" : "success"}>
              Tab switches {attempt.tabSwitchCount}
            </Badge>
            <Badge variant={(attempt.fullscreenExitCount ?? 0) > 0 ? "danger" : "success"}>
              <Maximize2 className="mr-1 h-3 w-3" /> Fullscreen exits {attempt.fullscreenExitCount ?? 0}
            </Badge>
            {attempt.autoSubmittedForViolation && (
              <Badge variant="danger" className="border-rose-300 bg-rose-100 text-rose-800">
                <ShieldAlert className="mr-1 h-3 w-3" /> Auto-Submitted for Violation
              </Badge>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Submitted <DateText value={attempt.submittedAt} withTime />
          </p>
        </Card>
      </div>

      <ScorePanel
        attemptId={attempt.id}
        attempt={attempt}
        exam={{ totalMarks: exam.totalMarks, enableViolationScoring: exam.enableViolationScoring, violationPenaltyPoints: exam.violationPenaltyPoints }}
        onSaved={() => void loadSheet(() => true)}
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap gap-2">
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
            All ({questions.length})
          </FilterChip>
          <FilterChip active={filter === "incorrect"} onClick={() => setFilter("incorrect")}>
            Incorrect ({incorrectCount})
          </FilterChip>
          <FilterChip active={filter === "pending"} onClick={() => setFilter("pending")}>
            Pending Manual ({pendingCount})
          </FilterChip>
          <FilterChip active={filter === "review"} onClick={() => setFilter("review")}>
            Marked for Review ({reviewCount})
          </FilterChip>
        </div>
        <span className="text-xs text-muted-foreground">
          Showing {visibleQuestions.length} of {questions.length} question{questions.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Question Breakdown */}
      {visibleQuestions.length === 0 ? (
        <EmptyState
          title="No questions match this filter"
          description="Try switching back to All questions."
          icon={<FileText className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-4">
          {visibleQuestions.map((item) => (
            <ResponseQuestionCard key={item.questionId} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

function DetailCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  tone: "blue" | "emerald" | "rose" | "slate";
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    emerald: "bg-emerald-50 text-emerald-600",
    rose: "bg-rose-50 text-rose-600",
    slate: "bg-slate-100 text-slate-600",
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", colors[tone])}>{icon}</div>
      </div>
    </Card>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-xs font-medium transition",
        active
          ? "border-blue-600 bg-blue-600 text-white shadow-sm"
          : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60"
      )}
    >
      {children}
    </button>
  );
}

function ResponseQuestionCard({ item }: { item: AttemptResponseItem }) {
  const number = item.orderIndex + 1;
  const studentText = formatResponse(item, item.responseData);
  const expectedText = formatExpectedAnswer(item);
  const isManual = item.isManuallyGraded;
  const pendingManual = item.isCorrect === null && !isManual && item.needsManualReview;

  return (
    <Card className="break-inside-avoid overflow-hidden p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">Q{number}</span>
          <Badge variant="info">{questionTypeLabel(item.type)}</Badge>
          <Badge variant="outline">{item.marks} mark{item.marks === 1 ? "" : "s"}</Badge>
          <Badge variant={item.difficulty === "HARD" ? "danger" : item.difficulty === "EASY" ? "success" : "secondary"}>
            {item.difficulty}
          </Badge>
          {item.markedForReview && (
            <Badge variant="warning" className="gap-1">
              <Bookmark className="h-3 w-3 fill-current" /> Marked for review
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isManual ? (
            <Badge variant="info">Manually graded</Badge>
          ) : pendingManual ? (
            <Badge variant="warning">Pending manual review</Badge>
          ) : (
            <Badge variant="secondary">Auto-graded</Badge>
          )}
          {item.isCorrect === true && (
            <Badge variant="success" className="gap-1">
              <CheckCircle2 className="h-3 w-3" /> Correct
            </Badge>
          )}
          {item.isCorrect === false && (
            <Badge variant="danger" className="gap-1">
              <XCircle className="h-3 w-3" /> Incorrect
            </Badge>
          )}
          <Badge variant={item.marksAwarded > 0 ? "success" : item.marksAwarded < 0 ? "danger" : "secondary"}>
            {round2(item.marksAwarded)} / {item.marks} marks
          </Badge>
        </div>
      </div>

      <div className="mt-4 text-sm font-medium leading-relaxed text-slate-900">
        {item.type === "FILL_BLANK" ? (
          <PromptWithBlanks prompt={item.prompt} />
        ) : (
          <p className="whitespace-pre-wrap">{item.prompt}</p>
        )}
      </div>

      {item.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.imageUrl}
          alt={`Question ${number} attachment`}
          className="mt-3 max-h-72 rounded-lg border bg-white object-contain"
        />
      )}

      {/* Rich type-specific breakdown for MCQ / Matching / Fill Blank */}
      {(item.type === "MCQ_SINGLE" || item.type === "MCQ_MULTI" || item.type === "MCQ_MULTIPLE") && (
        <McqBreakdown item={item} />
      )}
      {item.type === "MCQ_MULTIPLE" && (
        <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs text-blue-950">
          <p className="font-semibold">FULL_MARKS_SCHEMA applied</p>
          <p className="mt-1">{item.schemaRule ?? "Exact match grading"}</p>
          <p className="mt-1">
            Selected: <strong className="font-mono">{item.selectedOptions?.join(", ") || "—"}</strong> · Expected:{" "}
            <strong className="font-mono">{item.expectedOptions?.join(", ") || "—"}</strong> · Earned:{" "}
            <strong>{round2(item.marksAwarded)} / {item.marks}</strong>
          </p>
        </div>
      )}
      {item.type === "MATCHING" && <MatchingBreakdown item={item} />}
      {item.type === "FILL_BLANK" && <FillBlankBreakdown item={item} />}

      {/* Side-by-side summary for all 7 question types */}
      {item.type !== "MATCHING" && item.type !== "FILL_BLANK" && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div
            className={cn(
              "rounded-lg border p-3.5",
              item.isCorrect === true
                ? "border-emerald-200 bg-emerald-50/50"
                : item.isCorrect === false
                  ? "border-rose-200 bg-rose-50/40"
                  : "border-slate-200 bg-slate-50/70"
            )}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Student response</p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-900">{studentText}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Expected / correct answer</p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-900">{expectedText}</p>
          </div>
        </div>
      )}

      {item.teacherFeedback && (
        <div className="mt-3 flex gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 text-sm">
          <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">Teacher feedback</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-800">{item.teacherFeedback}</p>
          </div>
        </div>
      )}

      {item.explanation && (
        <div className="mt-3 flex gap-2.5 rounded-lg bg-secondary/60 p-3.5 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Explanation / rubric</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">{item.explanation}</p>
          </div>
        </div>
      )}
    </Card>
  );
}

function McqBreakdown({ item }: { item: AttemptResponseItem }) {
  const options = asStringArray(item.options);
  if (options.length === 0) return null;

  const useLetters = item.type === "MCQ_MULTIPLE";
  const selectedLetters = new Set(item.selectedOptions ?? []);
  const correctLetters = new Set(item.expectedOptions ?? []);
  const selectedSet = new Set<number>(
    item.type === "MCQ_SINGLE"
      ? item.responseData !== null && item.responseData !== undefined && item.responseData !== "" && Number.isInteger(Number(item.responseData))
        ? [Number(item.responseData)]
        : []
      : asNumberArray(item.responseData)
  );
  const correctSet = new Set<number>(
    item.type === "MCQ_SINGLE"
      ? item.correctAnswer !== null && item.correctAnswer !== undefined && item.correctAnswer !== "" && Number.isInteger(Number(item.correctAnswer))
        ? [Number(item.correctAnswer)]
        : []
      : asNumberArray(item.correctAnswer)
  );

  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2">
      {options.map((opt, idx) => {
        const letter = String.fromCharCode(65 + idx);
        const chosen = useLetters ? selectedLetters.has(letter) : selectedSet.has(idx);
        const correct = useLetters ? correctLetters.has(letter) : correctSet.has(idx);
        return (
          <div
            key={idx}
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              chosen && correct
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : chosen && !correct
                  ? "border-rose-300 bg-rose-50 text-rose-900"
                  : !chosen && correct
                    ? "border-emerald-200 border-dashed bg-emerald-50/40 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-600"
            )}
          >
            <span className="flex items-center gap-2">
              <span className="font-mono font-semibold opacity-70">{String.fromCharCode(65 + idx)}.</span>
              <span>{opt}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 font-medium">
              {chosen && correct && <><Check className="h-3.5 w-3.5 text-emerald-600" /> Selected & Correct</>}
              {chosen && !correct && <><X className="h-3.5 w-3.5 text-rose-600" /> Selected</>}
              {!chosen && correct && <span className="text-emerald-700">Correct</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function MatchingBreakdown({ item }: { item: AttemptResponseItem }) {
  const { left, right } = asMatchingOptions(item.options);
  if (left.length === 0) return null;
  const studentArr = Array.isArray(item.responseData) ? item.responseData : [];
  const correctArr = Array.isArray(item.correctAnswer) ? item.correctAnswer : [];

  return (
    <div className="mt-4 overflow-hidden rounded-lg border">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 uppercase text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-semibold">Prompt Item</th>
            <th className="px-3 py-2 font-semibold">Student Match</th>
            <th className="px-3 py-2 font-semibold">Correct Match</th>
            <th className="px-3 py-2 text-right font-semibold">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {left.map((label, i) => {
            const sIdx = Number(studentArr[i]);
            const cIdx = Number(correctArr[i]);
            const sVal = Number.isInteger(sIdx) && sIdx >= 0 ? right[sIdx] : undefined;
            const cVal = Number.isInteger(cIdx) && cIdx >= 0 ? right[cIdx] : undefined;
            const matched = sIdx === cIdx && sVal !== undefined;
            return (
              <tr key={i} className={matched ? "bg-emerald-50/30" : "bg-rose-50/20"}>
                <td className="px-3 py-2 font-medium text-slate-900">{label}</td>
                <td className="px-3 py-2 text-slate-800">{sVal ?? "—"}</td>
                <td className="px-3 py-2 text-emerald-800">{cVal ?? "—"}</td>
                <td className="px-3 py-2 text-right">
                  {matched ? (
                    <Badge variant="success" className="gap-1"><Check className="h-3 w-3" /> Match</Badge>
                  ) : (
                    <Badge variant="danger" className="gap-1"><X className="h-3 w-3" /> Mismatch</Badge>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FillBlankBreakdown({ item }: { item: AttemptResponseItem }) {
  const responses = asStringArray(item.responseData);
  const accepted = asStringMatrix(item.acceptedBlanks);
  const count = Math.max(
    (item.prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length,
    accepted.length,
    responses.length,
    1
  );

  return (
    <div className="mt-4 overflow-hidden rounded-lg border">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 uppercase text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-semibold">Blank</th>
            <th className="px-3 py-2 font-semibold">Student Response</th>
            <th className="px-3 py-2 font-semibold">Accepted Answers</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {Array.from({ length: count }, (_, i) => {
            const studentVal = responses[i]?.trim();
            const group = accepted[i] ?? [];
            return (
              <tr key={i}>
                <td className="px-3 py-2 font-medium text-slate-700">Blank {i + 1}</td>
                <td className="px-3 py-2 font-medium text-slate-900">{studentVal || "No response"}</td>
                <td className="px-3 py-2 text-emerald-800">{group.length ? group.join(" / ") : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
