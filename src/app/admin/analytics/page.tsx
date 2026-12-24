"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, RefreshCw, TrendingUp, Award, School, Radio } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader, KpiCard } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import type { AdminAnalytics } from "@/app/admin/_shared";

const GRADE_COLORS: Record<string, string> = {
  A: "#10b981",
  B: "#3b82f6",
  C: "#f59e0b",
  D: "#f97316",
  F: "#f43f5e",
};
const PASS_FAIL_COLORS = ["#10b981", "#f43f5e"];

export default function AdminAnalyticsPage() {
  const [data, setData] = React.useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<AdminAnalytics>("/api/analytics/admin"));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load analytics";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-80" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Institution Analytics" />
        <EmptyState title="Unable to load analytics" description={error ?? "An unexpected error occurred."} icon={<AlertTriangle className="h-8 w-8" />} />
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Retry
          </Button>
        </div>
      </div>
    );
  }

  const totalAttempts = data.passFail.reduce((sum, item) => sum + item.value, 0);
  const topSubject = data.subjectAverages[0];
  const bestClass = data.classComparison[0];
  const averageScore =
    totalAttempts > 0
      ? Math.round(
          (data.subjectAverages.reduce((sum, s) => sum + s.average * s.count, 0) / totalAttempts) * 100
        ) / 100
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institution Analytics"
        description="Subject performance, grade distribution, participation trends and class comparisons."
        actions={
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Overall Pass Rate"
          value={`${data.kpis.overallPassRate}%`}
          hint={`${totalAttempts} graded attempts`}
          tone="success"
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <KpiCard
          label="Average Score"
          value={`${averageScore}%`}
          hint={topSubject ? `Top subject: ${topSubject.subject} (${topSubject.average}%)` : "No subject data"}
          icon={<Award className="h-5 w-5" />}
        />
        <KpiCard
          label="Classes Compared"
          value={data.classComparison.length}
          hint={bestClass ? `Highest average: ${bestClass.className}` : "No class data"}
          icon={<School className="h-5 w-5" />}
        />
        <KpiCard
          label="Live Exams / Reviews"
          value={`${data.kpis.liveExamsNow} / ${data.kpis.pendingManualReviews}`}
          hint="Active exams / pending manual grades"
          tone="warning"
          icon={<Radio className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Subject-wise Average Scores</CardTitle>
            <CardDescription>Average percentage achieved per subject</CardDescription>
          </CardHeader>
          <CardContent>
            {data.subjectAverages.length === 0 ? (
              <EmptyState title="No subject data" />
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.subjectAverages} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="subject" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={60} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => [`${value}%`, "Average"]} />
                    <Bar dataKey="average" name="Average %" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pass / Fail Distribution</CardTitle>
            <CardDescription>Overall outcome split across all attempts</CardDescription>
          </CardHeader>
          <CardContent>
            {totalAttempts === 0 ? (
              <EmptyState title="No outcome data" />
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.passFail} dataKey="value" nameKey="name" cx="50%" cy="45%" outerRadius={90} paddingAngle={3}>
                      {data.passFail.map((entry, index) => (
                        <Cell key={entry.name} fill={PASS_FAIL_COLORS[index % PASS_FAIL_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend verticalAlign="bottom" />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Grade Distribution</CardTitle>
            <CardDescription>Number of attempts by letter grade (A–F)</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.gradeDistribution} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="grade" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Attempts" radius={[4, 4, 0, 0]}>
                    {data.gradeDistribution.map((item) => (
                      <Cell key={item.grade} fill={GRADE_COLORS[item.grade] ?? "#64748b"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Participation Trends</CardTitle>
            <CardDescription>Monthly submitted attempt volume</CardDescription>
          </CardHeader>
          <CardContent>
            {data.participationTrends.length === 0 ? (
              <EmptyState title="No participation data yet" />
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.participationTrends} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="attempts" name="Attempts" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Class vs Class Comparison</CardTitle>
            <CardDescription>Average score and pass rate by class group</CardDescription>
          </CardHeader>
          <CardContent>
            {data.classComparison.length === 0 ? (
              <EmptyState title="No class comparison data" />
            ) : (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.classComparison} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="className" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={60} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend verticalAlign="bottom" />
                    <Bar dataKey="average" name="Average %" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="passRate" name="Pass Rate %" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
