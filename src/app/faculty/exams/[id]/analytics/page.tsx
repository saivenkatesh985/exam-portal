"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  Clock,
  Eye,
  Flame,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { KpiCard, PageHeader, StatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import { ExportButtons } from "../../../_components/export-buttons";
import type { ExamAnalytics } from "../../../_components/types";

type SortKey = "rank" | "studentName" | "score" | "percentage" | "timeTakenMinutes" | "tabSwitchCount";

const COLORS = ["#16a34a", "#e11d48"];

export default function ExamAnalyticsPage() {
  const params = useParams<{ id: string }>();
  const examId = params.id;
  const [data, setData] = React.useState<ExamAnalytics | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [sortKey, setSortKey] = React.useState<SortKey>("rank");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");

  React.useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<ExamAnalytics>(`/api/analytics/exams/${examId}`);
        if (active) setData(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load analytics";
        if (active) {
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [examId]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "rank" || key === "studentName" ? "asc" : "desc");
    }
  }

  const leaderboard = React.useMemo(() => {
    if (!data) return [];
    const rows = [...data.leaderboard];
    rows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp = typeof av === "string" && typeof bv === "string"
        ? av.localeCompare(bv)
        : Number(av) - Number(bv);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return rows;
  }, [data, sortKey, sortDir]);

  const hardestIds = React.useMemo(
    () => new Set((data?.hardestQuestions ?? []).map((q) => q.questionId)),
    [data]
  );
  const passFail = data
    ? [
        { name: "Pass", value: data.summary.passed },
        { name: "Fail", value: data.summary.failed },
      ]
    : [];
  const accuracyData = (data?.questionAccuracy ?? []).map((q) => ({
    ...q,
    label: `Q${q.orderIndex}`,
    shortPrompt: q.prompt.length > 55 ? `${q.prompt.slice(0, 55)}…` : q.prompt,
  }));

  return (
    <div>
      <PageHeader
        title="Exam Analytics"
        description={data ? `${data.exam.title} · ${data.exam.subject}` : "Performance breakdown and item analysis"}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/faculty/exams/${examId}/grading`}>
              <Button variant="outline" size="sm">Grading Queue</Button>
            </Link>
            <Link href={`/faculty/exams/${examId}/edit`}>
              <Button variant="outline" size="sm">Edit Exam</Button>
            </Link>
            <ExportButtons examId={examId} />
          </div>
        }
      />

      {error && (
        <Card className="mb-5 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Retry</Button>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
          <Skeleton className="h-96" />
        </div>
      ) : !data || data.summary.count === 0 ? (
        <EmptyState
          title="No analytics available yet"
          description="Analytics populate once students submit attempts for this exam."
          icon={<BarChart3 className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Pass Marks: {data.exam.passMarks} / {data.exam.totalMarks}</Badge>
            <Badge variant={data.exam.isPublished ? "success" : "secondary"}>
              {data.exam.isPublished ? "Published" : "Draft"}
            </Badge>
            <Badge variant={data.exam.resultsPublished ? "success" : "warning"}>
              {data.exam.resultsPublished ? "Results Released" : "Results Hidden"}
            </Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard label="Highest" value={`${data.summary.highest}%`} icon={<Award className="h-5 w-5" />} tone="success" />
            <KpiCard label="Lowest" value={`${data.summary.lowest}%`} icon={<Target className="h-5 w-5" />} tone="danger" />
            <KpiCard label="Mean" value={`${data.summary.mean}%`} icon={<TrendingUp className="h-5 w-5" />} />
            <KpiCard label="Median" value={`${data.summary.median}%`} icon={<BarChart3 className="h-5 w-5" />} />
            <KpiCard label="Pass Rate" value={`${data.summary.passRate}%`} icon={<Users className="h-5 w-5" />} tone="success" hint={`${data.summary.passed} pass · ${data.summary.failed} fail`} />
            <KpiCard label="Avg Time" value={`${data.summary.averageTimeMinutes} min`} icon={<Clock className="h-5 w-5" />} hint={`${data.summary.count} attempts`} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Score Distribution</CardTitle>
                <CardDescription>Percentage bands across all submitted attempts</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.histogram} margin={{ top: 8, right: 12, bottom: 4, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={55} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Students" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Pass / Fail Breakdown</CardTitle>
                <CardDescription>{data.summary.passed} passed and {data.summary.failed} failed</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={passFail} dataKey="value" nameKey="name" cx="50%" cy="45%" outerRadius={85} label>
                      {passFail.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Question-by-Question Accuracy</CardTitle>
                  <CardDescription>Questions highlighted in amber/rose are among the hardest</CardDescription>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Flame className="h-3.5 w-3.5 text-rose-500" />
                  {data.hardestQuestions.length} hardest question{data.hardestQuestions.length === 1 ? "" : "s"}
                </div>
              </div>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={accuracyData} margin={{ top: 8, right: 12, bottom: 40, left: -15 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} />
                  <YAxis domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) => [`${value}%`, "Accuracy"]}
                    labelFormatter={(label) => {
                      const item = accuracyData.find((q) => q.label === String(label));
                      return item ? `${label} — ${item.shortPrompt}` : String(label);
                    }}
                  />
                  <Bar dataKey="accuracy" name="Accuracy" radius={[4, 4, 0, 0]}>
                    {accuracyData.map((entry) => (
                      <Cell
                        key={entry.questionId}
                        fill={
                          entry.accuracy < 40
                            ? "#e11d48"
                            : hardestIds.has(entry.questionId)
                            ? "#f59e0b"
                            : "#2563eb"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {data.hardestQuestions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Flame className="h-4 w-4 text-rose-500" /> Hardest Questions</CardTitle>
                <CardDescription>Lowest accuracy items for review and remediation</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">#</th>
                      <th className="px-4 py-3 font-medium">Prompt</th>
                      <th className="px-4 py-3 font-medium">Type</th>
                      <th className="px-4 py-3 font-medium">Accuracy</th>
                      <th className="px-4 py-3 font-medium">Avg Marks</th>
                      <th className="px-4 py-3 font-medium">Responses</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.hardestQuestions.map((q) => (
                      <tr key={q.questionId} className="hover:bg-slate-50/50">
                        <td className="px-4 py-3 font-semibold">Q{q.orderIndex}</td>
                        <td className="max-w-md px-4 py-3">
                          <p className="line-clamp-2 text-sm">{q.prompt}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{q.type.replace("_", " ")}</td>
                        <td className="px-4 py-3">
                          <Badge variant={q.accuracy < 40 ? "danger" : "warning"}>{q.accuracy}%</Badge>
                        </td>
                        <td className="px-4 py-3 tabular-nums">{q.averageMarks} / {q.marks}</td>
                        <td className="px-4 py-3 tabular-nums">{q.correctCount} / {q.responseCount} correct</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Student Leaderboard</CardTitle>
              <CardDescription>Click any column header to sort · tab switch counts flagged in red</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                  <tr>
                    {(
                      [
                        ["rank", "Rank"],
                        ["studentName", "Student"],
                        ["score", "Score"],
                        ["percentage", "%"],
                        ["timeTakenMinutes", "Time (min)"],
                        ["tabSwitchCount", "Tab Switches"],
                      ] as Array<[SortKey, string]>
                    ).map(([key, label]) => (
                      <th key={key} className="px-4 py-3 font-medium">
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          {label}
                          {sortKey === key && (sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </button>
                      </th>
                    ))}
                    <th className="px-4 py-3 font-medium">Result</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                    <th className="px-4 py-3 text-right font-medium">Responses</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {leaderboard.map((row) => (
                    <tr key={`${row.studentId}-${row.examId}`} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 font-semibold tabular-nums">#{row.rank}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{row.studentName}</p>
                        <p className="text-xs text-muted-foreground">{row.className || "Unassigned"}</p>
                      </td>
                      <td className="px-4 py-3 font-medium tabular-nums">{row.score} / {row.totalMarks}</td>
                      <td className="px-4 py-3 tabular-nums">{row.percentage}%</td>
                      <td className="px-4 py-3 tabular-nums">{row.timeTakenMinutes} min</td>
                      <td className="px-4 py-3 tabular-nums">
                        <Badge variant={row.tabSwitchCount > 0 ? "danger" : "secondary"}>{row.tabSwitchCount}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Badge variant={row.isPassed ? "success" : "danger"}>{row.isPassed ? "Pass" : "Fail"}</Badge>
                          <StatusBadge status={row.status} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(row.submittedAt, true)}</td>
                      <td className="px-4 py-3 text-right">
                        {row.attemptId ? (
                          <Link href={`/faculty/exams/${examId}/attempts/${row.attemptId}`}>
                            <Button variant="outline" size="sm">
                              <Eye className="h-3.5 w-3.5" /> View
                            </Button>
                          </Link>
                        ) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
