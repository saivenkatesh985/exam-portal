"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock3,
  FileText,
  Lock,
} from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api";
import { formatDate, gradeLetter, round2 } from "@/lib/utils";
import { PageHeader, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import { formatTimeTaken } from "../../_lib/question-helpers";

interface StudentMarkItem {
  questionId: string;
  orderIndex: number;
  prompt: string;
  marks: number;
  marksAwarded: number;
}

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
    originalScore?: number | null;
    isPassed: boolean;
  };
  exam: {
    id: string;
    title: string;
    subject: string;
    totalMarks: number;
    passMarks: number;
    resultsPublished: boolean;
  };
  breakdown: StudentMarkItem[];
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
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Original Score"
          value={`${attempt.originalScore ?? attempt.totalScore} / ${exam.totalMarks}`}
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

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Question-wise Marks</h2>
        <span className="text-sm text-slate-500">{breakdown.length} question{breakdown.length === 1 ? "" : "s"}</span>
      </div>

      {breakdown.length === 0 ? (
        <EmptyState title="No questions to display" description="This exam had no questions." />
      ) : (
        <Table>
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3 font-bold">Q#</th>
              <th className="px-4 py-3 font-bold">Question</th>
              <th className="px-4 py-3 text-right font-bold">Marks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {breakdown.map((item, index) => (
              <tr key={item.questionId} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 align-top">
                  <Badge variant="outline" className="font-code font-mono">{index + 1}</Badge>
                </td>
                <td className="px-4 py-3 text-sm text-slate-800 whitespace-pre-wrap">{item.prompt}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap text-sm font-bold text-slate-900">
                  {round2(item.marksAwarded)} / {round2(item.marks)}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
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
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">{icon}</div>
      </div>
    </Card>
  );
}
