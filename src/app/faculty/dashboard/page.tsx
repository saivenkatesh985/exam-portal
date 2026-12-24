"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookOpenCheck,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  Loader2,
  Plus,
  Radio,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { DateText, ExamStatusBadge, KpiCard, PageHeader, StatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import type { FacultyAnalyticsKpis, FacultyExam, FacultyMarkRow } from "../_components/types";

interface FacultyAnalyticsResponse {
  kpis: FacultyAnalyticsKpis;
  recentMarks: FacultyMarkRow[];
}

export default function FacultyDashboardPage() {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [analytics, setAnalytics] = React.useState<FacultyAnalyticsResponse | null>(null);
  const [exams, setExams] = React.useState<FacultyExam[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [analyticsData, examsData] = await Promise.all([
        apiFetch<FacultyAnalyticsResponse>("/api/analytics/faculty"),
        apiFetch<FacultyExam[]>("/api/exams"),
      ]);
      setAnalytics(analyticsData);
      setExams(examsData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load dashboard";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const kpis = analytics?.kpis;
  const recentExams = [...exams]
    .sort((a, b) => new Date(b.createdAt ?? b.startTime).getTime() - new Date(a.createdAt ?? a.startTime).getTime())
    .slice(0, 5);
  const recentMarks = analytics?.recentMarks ?? [];

  return (
    <div>
      <PageHeader
        title="Faculty Dashboard"
        description="Your exams, grading workload, and recent student performance at a glance."
        actions={
          <Link href="/faculty/exams/new">
            <Button>
              <Plus className="h-4 w-4" /> Create Exam
            </Button>
          </Link>
        }
      />

      {error && (
        <Card className="mb-6 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
          </div>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {loading || !kpis ? (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32" />)
        ) : (
          <>
            <KpiCard label="My Exams" value={kpis.myExams} icon={<ClipboardList className="h-5 w-5" />} hint="Created or assigned" />
            <KpiCard label="Live Now" value={kpis.liveExamsNow} icon={<Radio className="h-5 w-5" />} tone="success" hint="Published & active" />
            <KpiCard
              label="Pending Reviews"
              value={kpis.pendingManualReviews}
              icon={<ClipboardCheck className="h-5 w-5" />}
              tone={kpis.pendingManualReviews > 0 ? "warning" : "default"}
              hint="Awaiting manual grading"
            />
            <KpiCard label="Students" value={kpis.students} icon={<Users className="h-5 w-5" />} hint="In your classes" />
            <KpiCard label="Pass Rate" value={`${kpis.passRate}%`} icon={<TrendingUp className="h-5 w-5" />} tone="success" hint="Across graded attempts" />
            <KpiCard label="Graded Submissions" value={kpis.gradedSubmissions} icon={<BookOpenCheck className="h-5 w-5" />} hint="Processed marks" />
          </>
        )}
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Exams</CardTitle>
              <CardDescription>Quick access to edit, grade, and review analytics</CardDescription>
            </div>
            <Link href="/faculty/exams">
              <Button variant="link" size="sm">View all</Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24" />)
            ) : recentExams.length === 0 ? (
              <EmptyState
                title="No exams yet"
                description="Create your first exam to start assessing students."
                icon={<ClipboardList className="h-8 w-8" />}
              />
            ) : (
              recentExams.map((exam) => (
                <div key={exam.id} className="rounded-lg border p-4 transition hover:border-blue-200 hover:bg-slate-50/60">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{exam.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {exam.subject}
                        {exam.classGroup ? ` · ${exam.classGroup.name}` : " · All students"}
                        {` · ${exam._count?.questions ?? 0} questions`}
                        {` · ${exam._count?.attempts ?? 0} attempts`}
                      </p>
                    </div>
                    <ExamStatusBadge exam={exam} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      <DateText value={exam.startTime} withTime />
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <Link href={`/faculty/exams/${exam.id}/edit`}>
                        <Button variant="outline" size="sm">Edit</Button>
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/grading`}>
                        <Button variant="outline" size="sm">Grade</Button>
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/analytics`}>
                        <Button variant="secondary" size="sm">Analytics</Button>
                      </Link>
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Marks</CardTitle>
            <CardDescription>Latest graded submissions across your exams</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-64" />
            ) : recentMarks.length === 0 ? (
              <EmptyState
                title="No marks recorded"
                description="Marks appear here once students submit their attempts."
                icon={<GraduationCap className="h-8 w-8" />}
              />
            ) : (
              <Table>
                <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Exam</th>
                    <th className="px-4 py-3 font-medium">Score</th>
                    <th className="px-4 py-3 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recentMarks.map((row, idx) => (
                    <tr key={`${row.studentId}-${row.examId}-${idx}`} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{row.studentName}</p>
                        <p className="text-xs text-muted-foreground">{row.className || "Unassigned"}</p>
                      </td>
                      <td className="max-w-[200px] px-4 py-3">
                        <p className="truncate text-sm">{row.examTitle}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(row.submittedAt, true)}</p>
                      </td>
                      <td className="px-4 py-3 font-medium tabular-nums">
                        {row.score} / {row.totalMarks}
                        <span className="ml-1.5 text-xs text-muted-foreground">({row.percentage}%)</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={row.status} />
                          <Badge variant={row.isPassed ? "success" : "danger"}>
                            {row.isPassed ? "Pass" : "Fail"}
                          </Badge>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {loading && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading dashboard…
        </div>
      )}
    </div>
  );
}
