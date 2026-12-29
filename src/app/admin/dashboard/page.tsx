"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  GraduationCap,
  ClipboardList,
  Radio,
  TrendingUp,
  ClipboardCheck,
  ArrowRight,
  Download,
  BarChart3,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { formatDate, gradeLetter } from "@/lib/utils";
import { PageHeader, KpiCard, StatusBadge, DateText } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import type { AdminAnalytics } from "@/app/admin/_shared";

const quickLinks = [
  { href: "/admin/users", label: "Manage Users", description: "Create accounts, reset passwords, import CSV", icon: Users },
  { href: "/admin/exams", label: "Exam Control", description: "Publish, lock and manage all exams", icon: ClipboardList },
  { href: "/faculty/exams/new", label: "Create Exam", description: "Build and publish a new exam", icon: ClipboardList },
  { href: "/admin/marks", label: "Marks", description: "Review submitted scores", icon: ClipboardCheck },
  { href: "/admin/exports", label: "Download Center", description: "Export marks as CSV, Excel or PDF", icon: Download },
  { href: "/admin/analytics", label: "Institution Analytics", description: "Trends, grades and class comparison", icon: BarChart3 },
  { href: "/admin/audit", label: "Audit Trail", description: "Inspect administrative actions", icon: ShieldCheck },
];

const CHART_COLORS = ["#10b981", "#f43f5e"];

export default function AdminDashboardPage() {
  const [data, setData] = React.useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiFetch<AdminAnalytics>("/api/analytics/admin");
      setData(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load dashboard";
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-80 lg:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Admin Dashboard" />
        <EmptyState
          title="Unable to load dashboard"
          description={error ?? "An unexpected error occurred."}
          icon={<AlertTriangle className="h-8 w-8" />}
        />
        <div className="flex justify-center">
          <Button onClick={() => void load()} variant="outline">
            <RefreshCw className="h-4 w-4" /> Retry
          </Button>
        </div>
      </div>
    );
  }

  const { kpis, recentMarks, passFail } = data;
  const totalOutcomes = passFail.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Dashboard"
        description="Institution-wide overview of exams, users and assessment outcomes."
        actions={
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard label="Total Students" value={kpis.totalStudents} hint="Registered student accounts" icon={<GraduationCap className="h-5 w-5" />} />
        <KpiCard label="Total Faculty" value={kpis.totalFaculty} hint="Teaching staff accounts" icon={<Users className="h-5 w-5" />} />
        <KpiCard label="Total Exams" value={kpis.totalExams} hint="Across all classes" icon={<ClipboardList className="h-5 w-5" />} />
        <KpiCard
          label="Live Exams Now"
          value={kpis.liveExamsNow}
          hint="Published and currently active"
          tone="success"
          icon={<Radio className="h-5 w-5" />}
        />
        <KpiCard
          label="Overall Pass Rate"
          value={`${kpis.overallPassRate}%`}
          hint="Across all graded attempts"
          tone="success"
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <KpiCard
          label="Pending Manual Reviews"
          value={kpis.pendingManualReviews}
          tone={kpis.pendingManualReviews > 0 ? "warning" : "default"}
          hint="Awaiting faculty grading"
          icon={<ClipboardCheck className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Marks</CardTitle>
              <CardDescription>Latest submitted attempts across the institution</CardDescription>
            </div>
            <Link
              href="/admin/marks"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {recentMarks.length === 0 ? (
              <EmptyState title="No marks recorded yet" description="Submitted attempts will appear here." />
            ) : (
              <Table>
                <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Exam</th>
                    <th className="px-4 py-3 font-medium">Score</th>
                    <th className="px-4 py-3 font-medium">Grade</th>
                    <th className="px-4 py-3 font-medium">Result</th>
                    <th className="px-4 py-3 font-medium">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recentMarks.map((row, index) => (
                    <tr key={`${row.examId}-${row.studentId}-${index}`} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{row.studentName}</p>
                        <p className="text-xs text-muted-foreground">{row.studentEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{row.examTitle}</p>
                        <p className="text-xs text-muted-foreground">{row.subject}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {row.score}/{row.totalMarks}{" "}
                        <span className="text-xs text-muted-foreground">({row.percentage}%)</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{gradeLetter(row.percentage)}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                        <DateText value={row.submittedAt} withTime />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pass / Fail Split</CardTitle>
            <CardDescription>Outcome distribution over {totalOutcomes} graded attempts</CardDescription>
          </CardHeader>
          <CardContent>
            {totalOutcomes === 0 ? (
              <EmptyState title="No outcomes yet" description="Pass/fail data appears after submissions." />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={passFail}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="45%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {passFail.map((entry, index) => (
                        <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend verticalAlign="bottom" />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="mt-2 grid grid-cols-2 gap-3 text-center">
              {passFail.map((entry, index) => (
                <div key={entry.name} className="rounded-lg border p-3">
                  <p className="text-xs font-medium uppercase text-muted-foreground">{entry.name}</p>
                  <p className="mt-1 text-xl font-bold" style={{ color: CHART_COLORS[index % CHART_COLORS.length] }}>
                    {entry.value}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {totalOutcomes > 0 ? `${Math.round((entry.value / totalOutcomes) * 100)}%` : "0%"}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold tracking-tight text-slate-900">Quick Actions</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className="group">
                <Card className="h-full transition-shadow hover:shadow-md">
                  <CardContent className="flex items-start gap-4 p-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 group-hover:text-blue-700">{item.label}</p>
                        <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">Data last refreshed {formatDate(new Date(), true)}</p>
    </div>
  );
}
