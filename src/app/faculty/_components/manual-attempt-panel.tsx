"use client";

import * as React from "react";
import {
  BadgeCheck,
  GraduationCap,
  KeyRound,
  Loader2,
  Search,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { attemptLimitLabel, ExamPolicyBadges, scorePolicyLabel } from "./exam-policy-badges";
import type { FacultyExam } from "./types";

type ManualAction = "grant_bonus" | "set_limit" | "reset_access";

interface LookupStudent {
  id: string;
  name: string;
  email: string;
  rollNo: string | null;
  studentClass: string | null;
  branch?: string | null;
  section: string | null;
}

interface StudentAccessLookup {
  student: LookupStudent;
  attemptsUsed: number;
  allowedAttempts: number | null;
  bonusAttempts: number;
  accessGranted: boolean;
  note: string | null;
}

interface ManualAttemptResult {
  exam: { id: string; title: string };
  student: LookupStudent;
  override: {
    accessGranted: boolean;
    bonusAttempts: number;
    attemptLimitOverride: number | null;
    overrideReason: string | null;
    note: string | null;
  };
  attemptsUsed: number;
  allowedAttempts: number | null;
  attemptsRemaining: number | null;
}

const ACTION_OPTIONS: Array<{ value: ManualAction; label: string; hint: string }> = [
  { value: "grant_bonus", label: "Grant +1 Bonus Attempt", hint: "Adds one extra attempt on top of the current limit" },
  { value: "set_limit", label: "Set Custom Attempt Limit", hint: "Replaces the exam's base attempt limit (1–50)" },
  { value: "reset_access", label: "Reset / Unlock Access", hint: "Clears overrides and restores default exam access" },
];

export function ManualAttemptPanel({ onDone }: { onDone?: () => void }) {
  const [exams, setExams] = React.useState<FacultyExam[]>([]);
  const [examsLoading, setExamsLoading] = React.useState(true);
  const [examsError, setExamsError] = React.useState<string | null>(null);
  const [examId, setExamId] = React.useState("");
  const [rollNo, setRollNo] = React.useState("");
  const [action, setAction] = React.useState<ManualAction>("grant_bonus");
  const [attemptLimit, setAttemptLimit] = React.useState("2");
  const [note, setNote] = React.useState("");
  const [lookup, setLookup] = React.useState<StudentAccessLookup | null>(null);
  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [lookupError, setLookupError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiFetch<FacultyExam[]>("/api/exams", { silent: true });
        if (active) setExams(data);
      } catch (err) {
        if (active) setExamsError(err instanceof Error ? err.message : "Failed to load exams");
      } finally {
        if (active) setExamsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectedExam = exams.find((e) => e.id === examId) ?? null;
  const cleanRollNo = rollNo.trim();

  const refreshLookup = React.useCallback(async (targetExamId: string, targetRollNo: string, signal?: AbortSignal) => {
    const trimmed = targetRollNo.trim();
    if (!targetExamId || !trimmed) {
      setLookup(null);
      setLookupError(null);
      setLookupLoading(false);
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    try {
      const url = `/api/exams/${encodeURIComponent(targetExamId)}/student-access/by-roll-no?rollNo=${encodeURIComponent(trimmed)}`;
      const data = await apiFetch<StudentAccessLookup | null>(url, { silent: true, signal });
      if (!signal?.aborted) setLookup(data);
    } catch (err) {
      if (!signal?.aborted) {
        setLookup(null);
        setLookupError(err instanceof Error ? err.message : "Could not look up student");
      }
    } finally {
      if (!signal?.aborted) setLookupLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void refreshLookup(examId, rollNo, controller.signal);
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [examId, rollNo, refreshLookup]);

  async function submit() {
    if (!examId || !cleanRollNo || !lookup?.student) return;
    if (action === "set_limit") {
      const limit = Number(attemptLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        toast.error("Enter an attempt limit between 1 and 50");
        return;
      }
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<ManualAttemptResult>("/api/exams/manual-attempt", {
        method: "POST",
        body: JSON.stringify({
          examId,
          rollNo: cleanRollNo,
          action,
          ...(action === "set_limit" ? { attemptLimit: Number(attemptLimit) } : {}),
          note: note.trim() || null,
        }),
      });
      const allowance = res.allowedAttempts === null ? "Unlimited attempts" : `${res.allowedAttempts} allowed attempts`;
      const remaining = res.attemptsRemaining === null ? "unlimited remaining" : `${res.attemptsRemaining} remaining`;
      toast.success(`${res.student.name}: ${allowance} (${remaining})`);
      setNote("");
      await refreshLookup(examId, cleanRollNo);
      onDone?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update attempt access");
    } finally {
      setSubmitting(false);
    }
  }

  const student = lookup?.student ?? null;
  const canSubmit = Boolean(examId && cleanRollNo && student) && !submitting && !lookupLoading;

  return (
    <Card className="mb-6 border-blue-200 bg-gradient-to-br from-blue-50/60 to-white">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-700">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">Manual Attempt Access</CardTitle>
              <CardDescription>
                Grant a bonus attempt, set a custom limit, or unlock access by exam title and student roll number.
              </CardDescription>
            </div>
          </div>
          {student && <Badge variant="success"><BadgeCheck className="mr-1 h-3 w-3" /> Student verified</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {examsError && (
          <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {examsError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="manual-exam">Exam Title</Label>
            <Select
              id="manual-exam"
              value={examId}
              disabled={examsLoading}
              onChange={(e) => setExamId(e.target.value)}
            >
              <option value="">{examsLoading ? "Loading exams…" : "Select an exam…"}</option>
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.title} · {attemptLimitLabel(exam.maxAttempts)} · {scorePolicyLabel(exam.attemptScorePolicy)}
                </option>
              ))}
            </Select>
            {selectedExam && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <ExamPolicyBadges
                  showTiming={false}
                  timingMode={selectedExam.timingMode}
                  maxAttempts={selectedExam.maxAttempts}
                  attemptScorePolicy={selectedExam.attemptScorePolicy}
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="manual-roll-no">Student Roll No</Label>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="manual-roll-no"
                className="pl-9"
                placeholder="e.g. 2024CS042"
                value={rollNo}
                maxLength={60}
                autoComplete="off"
                disabled={!examId}
                onChange={(e) => setRollNo(e.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {examId ? "Looks up the student and their current attempt allowance automatically." : "Choose an exam first."}
            </p>
          </div>
        </div>

        {(lookupLoading || lookupError || cleanRollNo) && examId && (
          <div aria-live="polite">
            {lookupLoading ? (
              <div className="flex items-center gap-2 rounded-lg border bg-white p-3 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Looking up student…
              </div>
            ) : lookupError ? (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <UserX className="mt-0.5 h-4 w-4 shrink-0" /> {lookupError}
              </div>
            ) : student ? (
              <div className="rounded-lg border border-emerald-200 bg-white p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{student.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {student.email}
                        {student.rollNo ? ` · Roll: ${student.rollNo}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {[student.branch || student.studentClass, student.section ? `Section ${student.section}` : null]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="info">Used: {lookup?.attemptsUsed ?? 0}</Badge>
                    <Badge variant="secondary">
                      Allowed: {lookup?.allowedAttempts === null || lookup?.allowedAttempts === undefined ? "Unlimited" : lookup.allowedAttempts}
                    </Badge>
                    <Badge variant="warning">Bonus: +{lookup?.bonusAttempts ?? 0}</Badge>
                    {lookup?.accessGranted && <Badge variant="success">Access Granted</Badge>}
                  </div>
                </div>
                {lookup?.note && (
                  <p className="mt-2 text-xs text-muted-foreground">Override note: {lookup.note}</p>
                )}
              </div>
            ) : cleanRollNo ? (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <UserX className="h-4 w-4 shrink-0 text-amber-600" />
                No student found with Roll No <strong>{cleanRollNo}</strong>.
              </div>
            ) : null}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Attempt Action</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {ACTION_OPTIONS.map((opt) => (
              <label
                key={opt.value}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-left transition",
                  action === opt.value ? "border-blue-500 bg-blue-50/70" : "bg-white hover:bg-slate-50"
                )}
              >
                <input
                  type="radio"
                  name="manual-attempt-action"
                  value={opt.value}
                  checked={action === opt.value}
                  onChange={() => setAction(opt.value)}
                  className="mt-0.5 accent-blue-600"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-900">{opt.label}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{opt.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {action === "set_limit" && (
          <div className="max-w-xs space-y-2">
            <Label htmlFor="manual-attempt-limit">Custom Attempt Limit (1–50)</Label>
            <Input
              id="manual-attempt-limit"
              type="number"
              min={1}
              max={50}
              step={1}
              value={attemptLimit}
              onChange={(e) => setAttemptLimit(e.target.value)}
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="manual-attempt-note">Reason / Note <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Textarea
            id="manual-attempt-note"
            rows={2}
            maxLength={500}
            placeholder="Record why this access change is being granted…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <GraduationCap className="h-3.5 w-3.5" /> Only your own exams can be modified (Admins may modify any exam).
          </p>
          <Button onClick={() => void submit()} disabled={!canSubmit}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Apply Attempt Access
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
