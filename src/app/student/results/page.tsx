"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Award, CheckCircle2, ChevronRight, FileText, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, gradeLetter, round2 } from "@/lib/utils";
import { DateText, PageHeader, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";

interface StudentAttempt {
  id: string;
  attemptNumber: number;
  extraMinutes: number;
  status: string;
  totalScore: number;
  isPassed: boolean;
  startedAt: string;
  submittedAt: string | null;
}

interface StudentExam {
  id: string;
  title: string;
  subject: string;
  totalMarks: number;
  passMarks: number;
  resultsPublished: boolean;
  phase: string;
  attempts: StudentAttempt[];
}

interface ResultRow extends StudentAttempt {
  examId: string;
  examTitle: string;
  subject: string;
  totalMarks: number;
  passMarks: number;
  published: boolean;
  percentage: number;
}

export default function StudentResultsPage() {
  const router = useRouter();
  const [rows, setRows] = React.useState<ResultRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    apiFetch<StudentExam[]>("/api/exams")
      .then((exams) => {
        if (!active) return;
        const collected: ResultRow[] = [];
        for (const exam of Array.isArray(exams) ? exams : []) {
          for (const attempt of exam.attempts) {
            if (attempt.status === "IN_PROGRESS") continue;
            const percentage = exam.totalMarks > 0 ? round2((attempt.totalScore / exam.totalMarks) * 100) : 0;
            collected.push({
              ...attempt,
              examId: exam.id,
              examTitle: exam.title,
              subject: exam.subject,
              totalMarks: exam.totalMarks,
              passMarks: exam.passMarks,
              published: exam.resultsPublished,
              percentage,
            });
          }
        }
        collected.sort((a, b) => (b.submittedAt ?? b.startedAt).localeCompare(a.submittedAt ?? a.startedAt));
        setRows(collected);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load results");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const publishedRows = rows.filter((r) => r.published);
  const passes = publishedRows.filter((r) => r.isPassed).length;
  const avg = publishedRows.length
    ? round2(publishedRows.reduce((s, r) => s + r.percentage, 0) / publishedRows.length)
    : null;

  return (
    <div>
      <PageHeader title="My Results" description="Review your past attempts, published scores, and detailed question breakdowns." />

      {loading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
          </div>
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      ) : error ? (
        <EmptyState title="Could not load results" description={error} icon={<FileText className="h-8 w-8" />} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No attempts yet"
          description="Once you submit an exam attempt, it will appear here with its score as soon as results are published."
          icon={<Award className="h-8 w-8" />}
        />
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <SummaryCard label="Completed attempts" value={rows.length} />
            <SummaryCard label="Passed" value={passes} tone="success" />
            <SummaryCard label="Average percentage" value={avg === null ? "—" : `${avg}%`} tone="info" />
          </div>

          <div className="hidden md:block">
            <Table>
              <thead className="bg-secondary/60 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Exam</th>
                  <th className="px-4 py-3 font-medium">Attempt</th>
                  <th className="px-4 py-3 font-medium">Submitted</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">Percentage</th>
                  <th className="px-4 py-3 font-medium">Grade</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-secondary/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{row.examTitle}</p>
                      <p className="text-xs text-muted-foreground">{row.subject}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">Attempt #{row.attemptNumber}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      <DateText value={row.submittedAt ?? row.startedAt} withTime />
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold">
                      {row.published ? (
                        <>
                          {row.totalScore} / {row.totalMarks}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">(pass {row.passMarks})</span>
                        </>
                      ) : (
                        <span className="font-normal text-muted-foreground">Pending publication</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm font-semibold">{row.published ? `${row.percentage}%` : "—"}</td>
                    <td className="px-4 py-3">
                      {row.published ? (
                        <Badge variant="outline" className="text-sm">{gradeLetter(row.percentage)}</Badge>
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.published ? (
                          <Badge variant={row.isPassed ? "success" : "danger"} className="gap-1">
                            {row.isPassed ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                            {row.isPassed ? "Passed" : "Not passed"}
                          </Badge>
                        ) : (
                          <Badge variant="warning">Results not published</Badge>
                        )}
                        <StatusBadge status={row.status} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => router.push(`/student/results/${row.id}`)}>
                        View <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          <div className="grid gap-3 md:hidden">
            {rows.map((row) => (
              <Card key={row.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{row.examTitle}</p>
                    <p className="text-xs text-muted-foreground">{row.subject} · {formatDate(row.submittedAt ?? row.startedAt, true)}</p>
                  </div>
                  <Badge variant="outline">Attempt #{row.attemptNumber}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {row.published ? (
                    <p className="text-sm">
                      <span className="text-lg font-bold">{row.totalScore}</span>
                      <span className="text-muted-foreground"> / {row.totalMarks} ({row.percentage}%)</span>
                    </p>
                  ) : (
                    <Badge variant="warning">Results not published yet</Badge>
                  )}
                  <Button size="sm" variant="outline" onClick={() => router.push(`/student/results/${row.id}`)}>
                    View details <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {row.published && (
                  <div className="mt-2">
                    <Badge variant={row.isPassed ? "success" : "danger"}>{row.isPassed ? "Passed" : "Not passed"}</Badge>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value, tone = "default" }: { label: string; value: number | string; tone?: "default" | "success" | "info" }) {
  const toneClass = tone === "success" ? "text-emerald-700" : tone === "info" ? "text-blue-700" : "text-slate-900";
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold ${toneClass}`}>{value}</p>
    </Card>
  );
}
