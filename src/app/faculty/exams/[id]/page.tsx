"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Lock, Search, ShieldCheck, Unlock, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader, StatusBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";

interface AccessRow {
  studentId: string;
  name: string;
  email: string;
  rollNo: string;
  branch: string | null;
  section: string | null;
  inProgress: boolean;
  attemptsUsed: number;
  allowedAttempts: number | null;
  attemptsRemaining: number | null;
  accessGranted: boolean;
  bonusAttempts: number;
  attemptLimitOverride: number | null;
  note: string | null;
  external?: boolean;
}

interface AccessResponse {
  exam: {
    id: string;
    title: string;
    maxAttempts: number | null;
    attemptScorePolicy: string;
    restrictToGrantedStudents: boolean;
  };
  students: AccessRow[];
}

type AccessAction = "grant_access" | "revoke_access" | "grant_bonus" | "set_limit" | "reset_access";

export default function ExamAttemptAccessPage() {
  const params = useParams<{ id: string }>();
  const examId = params.id;
  const [data, setData] = React.useState<AccessResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [action, setAction] = React.useState<AccessAction>("grant_access");
  const [attemptLimit, setAttemptLimit] = React.useState("3");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [rollNosText, setRollNosText] = React.useState("");
  const [externalNote, setExternalNote] = React.useState("");
  const [externalBusy, setExternalBusy] = React.useState(false);
  const [externalResult, setExternalResult] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AccessResponse>(`/api/exams/${examId}/student-access`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [examId]);

  React.useEffect(() => { void load(); }, [load]);

  async function apply(studentIds: string[], act: AccessAction) {
    if (studentIds.length === 0) { toast.error("Select at least one student"); return; }
    if (act === "set_limit" && (!Number(attemptLimit) || Number(attemptLimit) < 1)) {
      toast.error("Enter a valid attempt limit (1–50)");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ updated: Array<{ name: string }> }>(`/api/exams/${examId}/student-access`, {
        method: "POST",
        body: JSON.stringify({
          studentIds,
          action: act,
          ...(act === "set_limit" ? { attemptLimit: Number(attemptLimit) } : {}),
          note: note.trim() || null,
        }),
      });
      toast.success(`Updated access for ${res.updated.length} student${res.updated.length === 1 ? "" : "s"}`);
      setSelected(new Set());
      setNote("");
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function applyExternalAccess(action: "grant" | "disable") {
    if (!rollNosText.trim()) {
      toast.error("Enter one or more Roll Numbers");
      return;
    }
    setExternalBusy(true);
    setExternalResult(null);
    try {
      const res = await apiFetch<{
        updated: Array<{ rollNo: string; name: string; accessGranted: boolean }>;
        notFound: string[];
      }>(`/api/exams/${examId}/student-access/by-roll-no`, {
        method: "POST",
        body: JSON.stringify({ rollNos: rollNosText, action, note: externalNote.trim() || undefined }),
      });
      const verb = action === "grant" ? "External access granted" : "Access disabled";
      setExternalResult(
        `${verb} for ${res.updated.length} student${res.updated.length === 1 ? "" : "s"}` +
          (res.notFound.length ? ` · Roll No not found: ${res.notFound.join(", ")}` : "")
      );
      toast.success(`${verb} for ${res.updated.length} student${res.updated.length === 1 ? "" : "s"}`);
      if (res.updated.length) {
        setRollNosText("");
        setExternalNote("");
        await load();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update external access");
    } finally {
      setExternalBusy(false);
    }
  }

  const rows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data?.students ?? [];
    return (data?.students ?? []).filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.rollNo.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.branch ?? "").toLowerCase().includes(q)
    );
  }, [data, search]);

  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.has(r.studentId));

  return (
    <div className="space-y-6">
      <PageHeader
        title={data ? `Attempt Access — ${data.exam.title}` : "Attempt Access"}
        description="Grant or revoke exam access, unlock bonus attempts, and set per-student attempt caps."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/faculty/exams/${examId}/edit`}><Button variant="outline" size="sm"><ArrowLeft className="h-3.5 w-3.5" /> Edit Exam</Button></Link>
            <Link href={`/faculty/exams/${examId}/grading`}><Button variant="outline" size="sm">Grading Queue</Button></Link>
            <Link href={`/faculty/exams/${examId}/analytics`}><Button variant="outline" size="sm">Analytics</Button></Link>
          </div>
        }
      />

      {data?.exam.restrictToGrantedStudents && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span><strong>Roster gating is enabled:</strong> only students with &ldquo;Access Granted&rdquo; may start this exam. All others receive 403.</span>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Bulk Attempt Access Actions</CardTitle>
          <CardDescription>Select students below, then choose an action. All changes are audit logged.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1 space-y-1">
            <Label htmlFor="access-action" className="text-xs">Action</Label>
            <Select id="access-action" value={action} onChange={(e) => setAction(e.target.value as AccessAction)}>
              <option value="grant_access">Enable Access (Grant)</option>
              <option value="revoke_access">Disable Access (Revoke)</option>
              <option value="grant_bonus">Grant +1 Bonus Attempt</option>
              <option value="set_limit">Set Custom Attempt Limit</option>
              <option value="reset_access">Reset / Unlock Access</option>
            </Select>
          </div>
          {action === "set_limit" && (
            <div className="w-32 space-y-1">
              <Label htmlFor="attempt-limit" className="text-xs">Attempt Limit</Label>
              <Input id="attempt-limit" type="number" min={1} max={50} value={attemptLimit} onChange={(e) => setAttemptLimit(e.target.value)} />
            </div>
          )}
          <div className="min-w-[200px] flex-1 space-y-1">
            <Label htmlFor="access-note" className="text-xs">Reason / Note (optional)</Label>
            <Input id="access-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Approved by HOD" />
          </div>
          <Button disabled={saving || selected.size === 0} onClick={() => void apply(Array.from(selected), action)}>
            <ShieldCheck className="h-4 w-4" /> Apply to {selected.size} selected
          </Button>
          <Button
            variant="outline"
            disabled={saving || rows.length === 0}
            onClick={() => void apply(rows.filter((r) => !r.accessGranted).map((r) => r.studentId), "grant_access")}
          >
            <CheckCircle2 className="h-4 w-4" /> Bulk Approve All
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">External Access by Roll No</CardTitle>
          <CardDescription>
            Grant or disable access for multiple students at once — including students outside the class roster or after the exam window has ended. Audit logged.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="external-roll-nos" className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Roll Numbers (comma, space or new line separated)
            </Label>
            <Textarea
              id="external-roll-nos"
              rows={2}
              value={rollNosText}
              onChange={(e) => setRollNosText(e.target.value)}
              placeholder="25EU05R0001, 25EU05R0002, 25EU05R0003"
              className="font-mono uppercase"
              disabled={externalBusy}
            />
            <p className="text-[11px] text-slate-400">Enter multiple Roll Numbers to give external access or disable access in one action.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="external-note" className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Reason / Note (optional)
            </Label>
            <Input
              id="external-note"
              value={externalNote}
              onChange={(e) => setExternalNote(e.target.value)}
              placeholder="e.g. Special external permission"
              disabled={externalBusy}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={externalBusy || !rollNosText.trim()} onClick={() => void applyExternalAccess("grant")}>
              <Unlock className="h-4 w-4" /> Grant External Access
            </Button>
            <Button variant="outline" disabled={externalBusy || !rollNosText.trim()} onClick={() => void applyExternalAccess("disable")}>
              <Lock className="h-4 w-4" /> Disable Access by Roll No
            </Button>
          </div>
          {externalResult && (
            <div role="alert" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {externalResult}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search Roll No, name, branch or email…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search students" />
        </div>
        <label className="flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.studentId)) : new Set())}
          />
          Select all visible ({rows.length})
        </label>
      </div>

      {loading ? (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState title="No eligible students found" description="Students enrolled in the exam's class will appear here." />
      ) : (
        <Table>
          <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-3"></th>
              <th className="px-3 py-3">Roll No</th>
              <th className="px-3 py-3">Student</th>
              <th className="px-3 py-3">Branch / Section</th>
              <th className="px-3 py-3">Attempts</th>
              <th className="px-3 py-3">Access</th>
              <th className="px-3 py-3 text-right">Quick Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.studentId} className="hover:bg-slate-50/70">
                <td className="px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.rollNo}`}
                    checked={selected.has(r.studentId)}
                    onChange={(e) => setSelected((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(r.studentId); else next.delete(r.studentId);
                      return next;
                    })}
                  />
                </td>
                <td className="px-3 py-2.5 font-mono text-xs font-semibold">{r.rollNo}</td>
                <td className="px-3 py-2.5">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-xs text-muted-foreground">{r.email}</p>
                </td>
                <td className="px-3 py-2.5 text-xs">
                  {[r.branch, r.section].filter(Boolean).join(" · ") || "—"}
                  {r.inProgress && <div className="mt-1"><StatusBadge status="IN_PROGRESS" /></div>}
                </td>
                <td className="px-3 py-2.5 text-xs">
                  {r.attemptsUsed} / {r.allowedAttempts === null ? "∞" : r.allowedAttempts}
                  {r.bonusAttempts > 0 && <Badge variant="info" className="ml-1">+{r.bonusAttempts} bonus</Badge>}
                  {r.attemptLimitOverride !== null && <Badge variant="secondary" className="ml-1">cap {r.attemptLimitOverride}</Badge>}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {r.accessGranted ? <Badge variant="success">Enabled</Badge> : <Badge variant="secondary">Disabled</Badge>}
                    {r.external && <Badge variant="info">External</Badge>}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <Button size="sm" variant={r.accessGranted ? "outline" : "default"} disabled={saving} onClick={() => void apply([r.studentId], r.accessGranted ? "revoke_access" : "grant_access")}>
                      {r.accessGranted ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      {r.accessGranted ? "Disable" : "Enable"}
                    </Button>
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => void apply([r.studentId], "grant_bonus")}>
                      <UserPlus className="h-3 w-3" /> +1 Attempt
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
