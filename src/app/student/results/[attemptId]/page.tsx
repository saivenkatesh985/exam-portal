"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock3,
  FileText,
  Info,
  Lock,
  MessageSquareText,
  XCircle,
} from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api";
import { cn, formatDate, gradeLetter, round2 } from "@/lib/utils";
import { PageHeader, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import {
  formatCorrectAnswer,
  formatStudentAnswer,
  formatTimeTaken,
  QUESTION_TYPE_LABELS,
  type QuestionType,
  type ResultBreakdownItem,
} from "../../_lib/question-helpers";

interface ResultResponse {
  student?: {
    id: string;
    name: string;
    email: string;
    rollNo?: string | null;
    employeeId?: string | null;
    studentClass?: string | null;
    branch?: string | null;
    section?: string | null;
  };
  attempt: {
    id: string;
    attemptNumber: number;
    extraMinutes: number;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    totalScore: number;
    isPassed: boolean;
    tabSwitchCount: number;
    fullscreenExitCount?: number;
    autoSubmittedForViolation?: boolean;
    violationReason?: string | null;
  };
  exam: {
    id: string;
    title: string;
    subject: string;
    totalMarks: number;
    passMarks: number;
    resultsPublished: boolean;
  };
  breakdown: ResultBreakdownItem[];
}

export default function StudentResultDetailPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = params.attemptId;
  const [data, setData] = React.useState<ResultResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [notPublished, setNotPublished] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    apiFetch<ResultResponse>(`/api/attempts/${attemptId}`, { silent: true })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 403) {
          setNotPublished(true);
        } else {
          setError(err instanceof Error ? err.message : "Could not load this result");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attemptId]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-lg" />)}
        </div>
        <Skeleton className="h-52 w-full rounded-lg" />
        <Skeleton className="h-52 w-full rounded-lg" />
      </div>
    );
  }

  if (notPublished) {
    return (
      <div className="space-y-4">
        <PageHeader title="Results pending" />
        <EmptyState
          title="Results not published yet"
          description="Your instructor has not published results for this exam. You will be able to view your score and question breakdown here once they are released."
          icon={<Lock className="h-9 w-9 text-amber-600" />}
        />
        <div className="flex justify-center">
          <Link href="/student/results">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" /> Back to My Results
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Result unavailable" />
        <EmptyState title="Could not load this result" description={error ?? "Result not found."} icon={<FileText className="h-8 w-8" />} />
        <div className="flex justify-center">
          <Link href="/student/results">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" /> Back to My Results
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const { attempt, exam, breakdown, student } = data;
  const rollNo = student?.rollNo?.trim() || student?.employeeId?.trim() || "N/A";
  const branch = student?.branch?.trim() || student?.studentClass?.trim() || null;
  const percentage = exam.totalMarks > 0 ? round2((attempt.totalScore / exam.totalMarks) * 100) : 0;

  return (
    <div>
      <PageHeader
        title={exam.title}
        description={`${exam.subject} · Attempt #${attempt.attemptNumber} submitted ${formatDate(attempt.submittedAt, true)}`}
        actions={
          <Link href="/student/results">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" /> All Results
            </Button>
          </Link>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Student Name</p>
          <p className="font-semibold text-slate-900 dark:text-foreground">{student?.name || "—"}</p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Roll No</p>
          <p className="font-mono font-semibold text-slate-900 dark:text-foreground">{rollNo}</p>
        </div>
        {branch && (
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Branch</p>
            <p className="font-medium text-slate-900 dark:text-foreground">
              {branch}{student?.section ? ` · ${student.section}` : ""}
            </p>
          </div>
        )}
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant="outline">Attempt #{attempt.attemptNumber}</Badge>
        {attempt.extraMinutes > 0 && <Badge variant="info">Extra time +{attempt.extraMinutes} min</Badge>}
        {attempt.autoSubmittedForViolation && (
          <Badge variant="danger" className="gap-1">
            <AlertTriangle className="h-3 w-3" /> Auto-submitted for violation
          </Badge>
        )}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Score"
          value={`${attempt.totalScore} / ${exam.totalMarks}`}
          hint={`Pass marks: ${exam.passMarks}`}
          icon={<Award className="h-5 w-5" />}
        />
        <StatCard
          label="Percentage & Grade"
          value={`${percentage}% · ${gradeLetter(percentage)}`}
          hint="Letter grade based on percentage"
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label="Time Taken"
          value={formatTimeTaken(attempt.startedAt, attempt.submittedAt)}
          hint={`Started ${formatDate(attempt.startedAt, true)}`}
          icon={<Clock3 className="h-5 w-5" />}
        />
        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Outcome</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant={attempt.isPassed ? "success" : "danger"} className="px-3 py-1 text-sm">
              {attempt.isPassed ? "Passed" : "Not passed"}
            </Badge>
            <StatusBadge status={attempt.status} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {attempt.isPassed ? "You met the passing criteria." : `You needed ${exam.passMarks} marks to pass.`}
          </p>
        </Card>
      </div>

      {(attempt.tabSwitchCount > 0 ||
        (attempt.fullscreenExitCount ?? 0) > 0 ||
        attempt.autoSubmittedForViolation ||
        attempt.violationReason) && (
        <div
          className={cn(
            "mb-6 flex items-start gap-3 rounded-lg border p-4 text-sm",
            attempt.autoSubmittedForViolation
              ? "border-rose-300 bg-rose-50 text-rose-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          )}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p>
              <strong>Integrity note:</strong> {attempt.tabSwitchCount} tab switch
              {attempt.tabSwitchCount === 1 ? "" : "es"} and {attempt.fullscreenExitCount ?? 0} fullscreen exit
              {(attempt.fullscreenExitCount ?? 0) === 1 ? "" : "s"} were recorded during this attempt.
            </p>
            {attempt.violationReason && <p>{attempt.violationReason}</p>}
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Question Breakdown</h2>
        <span className="text-sm text-muted-foreground">{breakdown.length} question{breakdown.length === 1 ? "" : "s"}</span>
      </div>

      {breakdown.length === 0 ? (
        <EmptyState title="No questions to display" description="This exam had no questions." />
      ) : (
        <div className="space-y-4">
          {breakdown.map((item, index) => (
            <QuestionReviewCard key={item.questionId} item={item} number={index + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">{icon}</div>
      </div>
    </Card>
  );
}

function QuestionReviewCard({ item, number }: { item: ResultBreakdownItem; number: number }) {
  const typeLabel = QUESTION_TYPE_LABELS[item.type as QuestionType] ?? item.type;
  const studentAnswer = formatStudentAnswer(item);
  const correctAnswer = formatCorrectAnswer(item);

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">Q{number}</Badge>
          <Badge variant="outline">{typeLabel}</Badge>
          <Badge variant="secondary">{item.marks} mark{item.marks === 1 ? "" : "s"}</Badge>
          {item.isManuallyGraded && <Badge variant="info">Manually graded</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.isCorrect === true ? (
            <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Correct</Badge>
          ) : item.isCorrect === false ? (
            <Badge variant="danger" className="gap-1"><XCircle className="h-3 w-3" /> Incorrect</Badge>
          ) : (
            <Badge variant="warning">Pending manual review</Badge>
          )}
          <Badge variant={item.marksAwarded > 0 ? "success" : item.marksAwarded < 0 ? "danger" : "secondary"}>
            {item.marksAwarded} / {item.marks} awarded
          </Badge>
        </div>
      </div>

      <p className="mt-3 whitespace-pre-wrap text-sm font-medium leading-relaxed text-slate-900">{item.prompt}</p>
      {item.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.imageUrl}
          alt={`Question ${number} diagram`}
          className="mt-3 max-h-72 rounded-md border bg-white object-contain"
        />
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className={cn("rounded-md border p-3", item.isCorrect === true ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-slate-50/60")}>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your answer</p>
          <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-900">{studentAnswer}</p>
        </div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Correct answer</p>
          <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-900">{correctAnswer}</p>
        </div>
      </div>

      {item.teacherFeedback && (
        <div className="mt-3 flex gap-2 rounded-md border border-blue-200 bg-blue-50/60 p-3 text-sm">
          <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Teacher feedback</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-800">{item.teacherFeedback}</p>
          </div>
        </div>
      )}

      {item.explanation && (
        <div className="mt-3 flex gap-2 rounded-md bg-secondary/60 p-3 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Explanation</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">{item.explanation}</p>
          </div>
        </div>
      )}
    </Card>
  );
}
