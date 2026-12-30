"use client";

import * as React from "react";
import { toast } from "sonner";
import { AlertTriangle, FilePenLine, Loader2, ShieldAlert, Save } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api";
import { formatIST } from "@/lib/date";
import { round2 } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";

interface ViolationEvent {
  type: string;
  reason: string;
  timestamp: string;
}

export interface AttemptScoreData {
  originalScore?: number | null;
  totalScore: number;
  tabSwitchCount: number;
  fullscreenExitCount?: number;
  extensionOrAiAlertCount?: number;
  autoSubmittedForViolation?: boolean;
  violationReason?: string | null;
  violationLogJson?: string | null;
  violationDeduction?: number | null;
  facultyAdjustedScore?: number | null;
  scoreOverrideReason?: string | null;
  scoreOverriddenAt?: string | null;
}

interface ScorePanelProps {
  attemptId: string;
  attempt: AttemptScoreData;
  exam: { totalMarks: number; enableViolationScoring?: boolean; violationPenaltyPoints?: number };
  onSaved: () => void;
}

function parseLog(json: string | null | undefined): ViolationEvent[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed)
      ? parsed.filter(
          (e): e is ViolationEvent =>
            Boolean(e) && typeof e === "object" &&
            typeof (e as ViolationEvent).type === "string" &&
            typeof (e as ViolationEvent).reason === "string" &&
            typeof (e as ViolationEvent).timestamp === "string"
        )
      : [];
  } catch {
    return [];
  }
}

/** Report-only violation details and inline score editor — never shown to students. */
export function ScorePanel({ attemptId, attempt, exam, onSaved }: ScorePanelProps) {
  const deduction = round2(attempt.violationDeduction ?? 0);
  const adjusted = attempt.facultyAdjustedScore ?? null;
  const showScoreEditor = Boolean(exam.enableViolationScoring) || deduction > 0 || adjusted !== null;
  const violationCount =
    attempt.tabSwitchCount + (attempt.fullscreenExitCount ?? 0) + (attempt.extensionOrAiAlertCount ?? 0);
  const log = parseLog(attempt.violationLogJson);
  const [editing, setEditing] = React.useState(false);
  const [adjustedValue, setAdjustedValue] = React.useState(String(adjusted ?? attempt.originalScore ?? attempt.totalScore));
  const [deductionValue, setDeductionValue] = React.useState(String(deduction));
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const lockRef = React.useRef(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    if (!reason.trim()) {
      setError("A reason is required for score changes.");
      return;
    }
    const facultyAdjustedScore = Number(adjustedValue);
    const violationDeduction = Number(deductionValue);
    if (!Number.isFinite(facultyAdjustedScore) || facultyAdjustedScore < 0 || facultyAdjustedScore > exam.totalMarks) {
      setError(`Adjusted score must be between 0 and ${exam.totalMarks}.`);
      return;
    }
    if (!Number.isFinite(violationDeduction) || violationDeduction < 0) {
      setError("Violation deduction must be 0 or greater.");
      return;
    }
    lockRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/attempts/${attemptId}/score`, {
        method: "PATCH",
        body: JSON.stringify({ facultyAdjustedScore, violationDeduction, reason: reason.trim() }),
        silent: true,
      });
      toast.success("Report score updated and logged in the Audit Log");
      setEditing(false);
      setReason("");
      onSaved();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Could not update score";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
      lockRef.current = false;
    }
  };

  return (
    <Card className="border-amber-200 print:border-slate-200">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {violationCount > 0 ? (
              <ShieldAlert className="h-5 w-5 text-amber-600" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-slate-400" />
            )}
            Integrity &amp; Report-Only Score
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {attempt.autoSubmittedForViolation && <Badge variant="danger">Auto-submitted for violation</Badge>}
            {showScoreEditor && !editing && (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <FilePenLine className="h-3.5 w-3.5" /> Edit Score
              </Button>
            )}
          </div>
        </div>
        <CardDescription>
          Original score and violation details are visible only to Faculty and Administrators. Students see their original score only.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-slate-50 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Original Marks</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {round2(attempt.originalScore ?? attempt.totalScore)} / {exam.totalMarks}
            </p>
          </div>
          <div className="rounded-lg border bg-slate-50 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Violation Count</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{violationCount}</p>
            <p className="text-[11px] text-muted-foreground">
              Tab {attempt.tabSwitchCount} · FS {attempt.fullscreenExitCount ?? 0} · Focus/Copy {attempt.extensionOrAiAlertCount ?? 0}
            </p>
          </div>
          <div className="rounded-lg border bg-slate-50 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Violation Deduction</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{deduction}</p>
          </div>
          <div className="rounded-lg border bg-slate-50 p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Faculty Adjusted Score</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {adjusted === null ? "—" : `${round2(adjusted)} / ${exam.totalMarks}`}
            </p>
          </div>
        </div>

        {attempt.violationReason && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Violation reason:</strong> {attempt.violationReason}
          </p>
        )}

        {log.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Violation Timeline (IST)</p>
            <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border p-3">
              {log.map((entry, idx) => (
                <div key={`${entry.timestamp}-${idx}`} className="flex flex-wrap items-start gap-2 text-xs">
                  <Badge variant="outline" className="font-mono text-[10px]">{entry.type}</Badge>
                  <span className="flex-1 text-slate-700">{entry.reason}</span>
                  <span className="text-muted-foreground">
                    {formatIST(entry.timestamp, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {attempt.scoreOverrideReason && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs text-blue-950">
            <p><strong>Override reason:</strong> {attempt.scoreOverrideReason}</p>
            {attempt.scoreOverriddenAt && (
              <p className="mt-1 text-muted-foreground">
                Recorded {formatIST(attempt.scoreOverriddenAt, { hour: "2-digit", minute: "2-digit", hour12: true })}
              </p>
            )}
          </div>
        )}

        {!showScoreEditor && !editing && (
          <p className="text-xs text-muted-foreground">
            Violation scoring is opt-in and currently OFF for this exam (penalty: {exam.violationPenaltyPoints ?? 0} per violation).
          </p>
        )}

        {editing && (
          <form onSubmit={submit} className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4 print:hidden">
            <p className="text-xs font-semibold text-mrdu-navy">Edit Report Score (original score &amp; answers are never modified)</p>
            <div aria-live="polite" role="alert">
              {error && <div className="rounded-md border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800">{error}</div>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="facultyAdjustedScore">Faculty Adjusted Score (0–{exam.totalMarks})</Label>
                <Input
                  id="facultyAdjustedScore"
                  type="number"
                  min={0}
                  max={exam.totalMarks}
                  step="0.5"
                  value={adjustedValue}
                  onChange={(e) => setAdjustedValue(e.target.value)}
                  disabled={saving}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="violationDeduction">Violation Deduction (≥ 0)</Label>
                <Input
                  id="violationDeduction"
                  type="number"
                  min={0}
                  step="0.5"
                  value={deductionValue}
                  onChange={(e) => setDeductionValue(e.target.value)}
                  disabled={saving}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="scoreOverrideReason">Reason (required, logged to Audit Log)</Label>
              <Textarea
                id="scoreOverrideReason"
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain the adjustment..."
                disabled={saving}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving || !reason.trim()}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {saving ? "Saving…" : "Save Score"}
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => { setEditing(false); setError(null); }}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
