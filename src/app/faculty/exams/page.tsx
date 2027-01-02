"use client";

import * as React from "react";
import Link from "next/link";
import {
  BarChart3,
  ClipboardList,
  Copy,
  Download,
  FilePenLine,
  GraduationCap,
  KeyRound,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch, downloadFile } from "@/lib/api";
import { DateText, ExamStatusBadge, PageHeader, StatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Toggle, EmptyState, Skeleton } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ExportButtons } from "../_components/export-buttons";
import { ExamPolicyBadges } from "../_components/exam-policy-badges";
import { ManualAttemptPanel } from "../_components/manual-attempt-panel";
import type { FacultyExam } from "../_components/types";

export default function FacultyExamsPage() {
  const [exams, setExams] = React.useState<FacultyExam[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<FacultyExam | null>(null);
  const [me, setMe] = React.useState<{ id: string; role: string } | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setExams(await apiFetch<FacultyExam[]>("/api/exams"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load exams";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    void apiFetch<{ user: { id: string; role: string } }>("/api/auth/me", { silent: true })
      .then((res) => setMe(res.user ?? null))
      .catch(() => {});
  }, [load]);

  async function togglePublish(exam: FacultyExam, isPublished: boolean) {
    setBusyId(exam.id);
    try {
      await apiFetch(`/api/exams/${exam.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isPublished }),
      });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? { ...e, isPublished } : e)));
      toast.success(isPublished ? "Exam published" : "Exam unpublished");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update exam");
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(exam: FacultyExam) {
    setBusyId(exam.id);
    try {
      const copy = await apiFetch<FacultyExam>(`/api/exams/${exam.id}/duplicate`, { method: "POST" });
      toast.success(`Duplicated as "${copy.title}"`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not duplicate exam");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.id);
    try {
      await apiFetch(`/api/exams/${target.id}`, { method: "DELETE" });
      toast.success("Exam deleted");
      setDeleteTarget(null);
      setExams((prev) => prev.filter((e) => e.id !== target.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete exam");
    } finally {
      setBusyId(null);
    }
  }

  const filtered = exams.filter((e) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      e.title.toLowerCase().includes(q) ||
      e.subject.toLowerCase().includes(q) ||
      (e.classGroup?.name ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <PageHeader
        title="My Exams"
        description="Create, publish, grade, and export your examinations."
        actions={
          <Link href="/faculty/exams/new">
            <Button>
              <Plus className="h-4 w-4" /> New Exam
            </Button>
          </Link>
        }
      />

      <ManualAttemptPanel onDone={() => void load()} />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search by title, subject, or class…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Export all marks:</span>
          <ExportButtons showLabel={false} />
        </div>
      </div>

      {error && (
        <Card className="mb-5 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={query ? "No matching exams" : "No exams created yet"}
          description={query ? "Try a different search term." : "Click New Exam to build your first examination."}
          icon={<ClipboardList className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((exam) => (
            <Card key={exam.id} className="overflow-hidden">
              <CardContent className="p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">{exam.title}</h2>
                      <ExamStatusBadge exam={exam} />
                      {exam.resultsPublished ? (
                        <Badge variant="success">Results Published</Badge>
                      ) : (
                        <Badge variant="secondary">Results Hidden</Badge>
                      )}
                      <Badge variant="outline">{exam.resultReleaseMode.replace("_", " ")}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {exam.subject} · {exam.classGroup ? `${exam.classGroup.name} (${exam.classGroup.code})` : "All students"}
                    </p>
                    <div className="mt-2">
                      <ExamPolicyBadges
                        timingMode={exam.timingMode}
                        maxAttempts={exam.maxAttempts}
                        attemptScorePolicy={exam.attemptScorePolicy}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                      <span><strong className="text-slate-700">{exam._count?.questions ?? 0}</strong> questions</span>
                      <span><strong className="text-slate-700">{exam._count?.attempts ?? 0}</strong> attempts</span>
                      <span><strong className="text-slate-700">{exam.totalMarks}</strong> total marks · pass {exam.passMarks}</span>
                      <span><strong className="text-slate-700">{exam.durationMinutes}m</strong> duration</span>
                      <span>Window: <DateText value={exam.startTime} withTime /> → <DateText value={exam.endTime} withTime /></span>
                    </div>
                    {exam.accessKey && (
                      <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs">
                        <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                        <span className="text-muted-foreground">Access Key:</span>
                        <code className="font-mono font-bold tracking-wider text-blue-800">{exam.accessKey}</code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(exam.accessKey ?? "");
                            toast.success("Access key copied");
                          }}
                          className="rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                        >
                          Copy
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-start gap-3 lg:items-end">
                    <div className="flex items-center gap-2 rounded-lg border bg-slate-50 px-3 py-2">
                      <Toggle
                        checked={exam.isPublished}
                        disabled={busyId === exam.id}
                        onCheckedChange={(v) => void togglePublish(exam, v)}
                        label={exam.isPublished ? "Published" : "Draft"}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void downloadFile(`/api/exams/${exam.id}/question-paper?format=pdf`, `question-paper-${exam.id}.pdf`)}
                      >
                        <Download className="h-3.5 w-3.5" /> Question Paper
                      </Button>
                      <Link href={`/faculty/exams/${exam.id}`}>
                        <Button variant="outline" size="sm"><ShieldCheck className="h-3.5 w-3.5" /> Student Access</Button>
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/edit`}>
                        <Button variant="outline" size="sm"><FilePenLine className="h-3.5 w-3.5" /> Edit</Button>
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/grading`}>
                        <Button variant="outline" size="sm"><GraduationCap className="h-3.5 w-3.5" /> Grade</Button>
                      </Link>
                      <Link href={`/faculty/exams/${exam.id}/analytics`}>
                        <Button variant="secondary" size="sm"><BarChart3 className="h-3.5 w-3.5" /> Analytics</Button>
                      </Link>
                      <Button
                        variant={exam.isEnabled === false ? "default" : "outline"}
                        size="sm"
                        disabled={busyId === exam.id}
                        onClick={async () => {
                          setBusyId(exam.id);
                          try {
                            await apiFetch(`/api/exams/${exam.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ isEnabled: exam.isEnabled === false }),
                            });
                            toast.success(exam.isEnabled === false ? "Exam enabled" : "Exam disabled");
                            await load();
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Could not update exam");
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        {exam.isEnabled === false ? "Enable" : "Disable"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === exam.id}
                        onClick={() => void duplicate(exam)}
                      >
                        <Copy className="h-3.5 w-3.5" /> Duplicate
                      </Button>
                      {me && (me.role === "ADMIN" || exam.createdById === me.id) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          disabled={busyId === exam.id}
                          onClick={() => setDeleteTarget(exam)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Marks:</span>
                      <ExportButtons examId={exam.id} showLabel={false} />
                    </div>
                  </div>
                </div>

                {exam.isLocked && (
                  <div className="mt-3">
                    <StatusBadge status="LOCKED" />
                    <span className="ml-2 text-xs text-muted-foreground">Locked by an administrator</span>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {busyId && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Working…
        </div>
      )}

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete exam?</DialogTitle>
            <DialogDescription>
              This permanently deletes <strong>{deleteTarget?.title}</strong> along with all its questions, attempts,
              and answers. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={busyId !== null} onClick={() => void confirmDelete()}>
              Delete Exam
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
