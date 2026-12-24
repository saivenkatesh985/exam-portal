"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Search,
  RefreshCw,
  AlertTriangle,
  Trash2,
  Pencil,
  ClipboardCheck,
  BarChart3,
  Lock,
  Unlock,
  ExternalLink,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDuration } from "@/lib/utils";
import { PageHeader, ExamStatusBadge, DateText } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, Skeleton, Table, Toggle } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ExamRow } from "@/app/admin/_shared";
import { ExamPolicyBadges } from "@/app/faculty/_components/exam-policy-badges";

type ToggleField = "isLocked" | "isPublished" | "resultsPublished";

export default function AdminExamsPage() {
  const [exams, setExams] = React.useState<ExamRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [classFilter, setClassFilter] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ExamRow | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const loadExams = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setExams(await apiFetch<ExamRow[]>("/api/exams"));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load exams";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const toggleField = async (exam: ExamRow, field: ToggleField, nextValue: boolean) => {
    setBusyId(exam.id);
    const previous = exam[field];
    setExams((rows) => rows.map((r) => (r.id === exam.id ? { ...r, [field]: nextValue } : r)));
    try {
      await apiFetch(`/api/exams/${exam.id}`, {
        method: "PATCH",
        body: JSON.stringify({ [field]: nextValue }),
      });
      const label = field === "isLocked" ? (nextValue ? "Locked" : "Unlocked") : field === "isPublished" ? (nextValue ? "Published" : "Unpublished") : nextValue ? "Results published" : "Results unpublished";
      toast.success(`${label}: ${exam.title}`);
      await loadExams();
    } catch (err) {
      setExams((rows) => rows.map((r) => (r.id === exam.id ? { ...r, [field]: previous } : r)));
      toast.error(err instanceof Error ? err.message : "Failed to update exam");
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/exams/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(`Deleted ${deleteTarget.title}`);
      setDeleteTarget(null);
      await loadExams();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete exam");
    } finally {
      setDeleteBusy(false);
    }
  };

  const classOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const exam of exams) {
      if (exam.classGroup) map.set(exam.classGroup.id, exam.classGroup.name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [exams]);

  const filtered = exams.filter((exam) => {
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      exam.title.toLowerCase().includes(q) ||
      exam.subject.toLowerCase().includes(q) ||
      (exam.classGroup?.name.toLowerCase().includes(q) ?? false) ||
      exam.createdBy.name.toLowerCase().includes(q);
    const matchesClass = !classFilter || exam.classId === classFilter;
    return matchesQuery && matchesClass;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exam Control"
        description="Publish exams, control result visibility and lock or delete assessments."
        actions={
          <Button variant="outline" onClick={() => void loadExams()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search exams"
              className="pl-9"
              placeholder="Search by title, subject, class or creator..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select aria-label="Filter by class" className="sm:w-56" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">All classes</option>
            {classOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : error ? (
        <EmptyState title="Unable to load exams" description={error} icon={<AlertTriangle className="h-8 w-8" />} />
      ) : filtered.length === 0 ? (
        <EmptyState title="No exams found" description="Try adjusting your search or class filter." />
      ) : (
        <Table>
          <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Exam</th>
              <th className="px-4 py-3 font-medium">Schedule</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Controls</th>
              <th className="px-4 py-3 font-medium">Faculty Pages</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((exam) => {
              const busy = busyId === exam.id;
              return (
                <tr key={exam.id} className="align-top hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{exam.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {exam.subject} · {exam.classGroup ? `${exam.classGroup.name} (${exam.classGroup.code})` : "All classes"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                      <Badge variant="outline">{exam._count.questions} questions</Badge>
                      <Badge variant="outline">{exam._count.attempts} attempts</Badge>
                      <Badge variant="outline">{exam.totalMarks} marks</Badge>
                      <Badge variant="outline">{formatDuration(exam.durationMinutes)}</Badge>
                    </div>
                    <div className="mt-1.5">
                      <ExamPolicyBadges
                        timingMode={exam.timingMode}
                        maxAttempts={exam.maxAttempts}
                        attemptScorePolicy={exam.attemptScorePolicy}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">By {exam.createdBy.name}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs">
                    <p className="font-medium text-slate-700">Start: <DateText value={exam.startTime} withTime /></p>
                    <p className="mt-0.5 text-muted-foreground">End: <DateText value={exam.endTime} withTime /></p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <ExamStatusBadge exam={exam} />
                    <div className="mt-1.5 flex flex-col gap-1">
                      <Badge variant={exam.isPublished ? "success" : "secondary"}>
                        {exam.isPublished ? "Exam Published" : "Unpublished"}
                      </Badge>
                      <Badge variant={exam.resultsPublished ? "info" : "secondary"}>
                        {exam.resultsPublished ? "Results Released" : "Results Hidden"}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex min-w-[150px] flex-col gap-2.5">
                      <Toggle
                        checked={exam.isPublished}
                        disabled={busy}
                        label="Publish exam"
                        onCheckedChange={(v) => void toggleField(exam, "isPublished", v)}
                      />
                      <Toggle
                        checked={exam.resultsPublished}
                        disabled={busy}
                        label="Publish results"
                        onCheckedChange={(v) => void toggleField(exam, "resultsPublished", v)}
                      />
                      <Toggle
                        checked={exam.isLocked}
                        disabled={busy}
                        label="Lock exam"
                        onCheckedChange={(v) => void toggleField(exam, "isLocked", v)}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1.5 text-xs">
                      <Link href={`/faculty/exams/${exam.id}/edit`} className="inline-flex items-center gap-1 text-primary hover:underline">
                        <Pencil className="h-3.5 w-3.5" /> Edit exam
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/grading`} className="inline-flex items-center gap-1 text-primary hover:underline">
                        <ClipboardCheck className="h-3.5 w-3.5" /> Grading
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/analytics`} className="inline-flex items-center gap-1 text-primary hover:underline">
                        <BarChart3 className="h-3.5 w-3.5" /> Analytics
                      </Link>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title={exam.isLocked ? "Unlock exam" : "Lock exam"}
                        aria-label={exam.isLocked ? `Unlock ${exam.title}` : `Lock ${exam.title}`}
                        disabled={busy}
                        onClick={() => void toggleField(exam, "isLocked", !exam.isLocked)}
                      >
                        {exam.isLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                      </Button>
                      <Link
                        href={`/faculty/exams/${exam.id}/edit`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-slate-900"
                        title="Open faculty editor"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        aria-label={`Delete ${exam.title}`}
                        title="Delete exam"
                        onClick={() => setDeleteTarget(exam)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Exam</DialogTitle>
            <DialogDescription>
              Permanently delete &ldquo;{deleteTarget?.title}&rdquo;? This will remove all its questions, attempts and marks.
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deleteBusy} onClick={() => void confirmDelete()}>
              {deleteBusy ? "Deleting..." : "Delete Exam"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
