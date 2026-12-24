"use client";

import * as React from "react";
import { Clock, Loader2, Unlock } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { cn, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ExtraTimeResult {
  attemptId: string;
  attemptNumber: number;
  extraMinutes: number;
  extraTimeNote: string | null;
  deadline: string;
}

interface GrantAttemptResult {
  examId: string;
  studentId: string;
  bonusAttempts: number;
  overrideReason: string | null;
}

const MINUTE_PRESETS = [5, 10, 15, 30] as const;

export function StudentOverrideActions({
  examId,
  studentId,
  studentName,
  compact = false,
  onDone,
}: {
  examId: string;
  studentId: string;
  studentName: string;
  compact?: boolean;
  onDone: () => Promise<void> | void;
}) {
  const [extraOpen, setExtraOpen] = React.useState(false);
  const [attemptOpen, setAttemptOpen] = React.useState(false);
  const [minutes, setMinutes] = React.useState("10");
  const [extraNote, setExtraNote] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState<"extra" | "attempt" | null>(null);

  function openExtra() {
    setMinutes("10");
    setExtraNote("");
    setExtraOpen(true);
  }

  function openAttempt() {
    setReason("");
    setAttemptOpen(true);
  }

  async function submitExtra(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(minutes);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 240) {
      toast.error("Enter a whole number of minutes between 1 and 240");
      return;
    }
    setBusy("extra");
    try {
      const result = await apiFetch<ExtraTimeResult>(
        `/api/exams/${examId}/students/${studentId}/extra-time`,
        {
          method: "POST",
          body: JSON.stringify({ minutes: parsed, note: extraNote.trim() || null }),
        }
      );
      toast.success(
        `+${parsed}m granted to ${studentName} (total +${result.extraMinutes}m) · New deadline: ${formatDate(result.deadline, true)}`
      );
      setExtraOpen(false);
      await onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not grant extra time");
    } finally {
      setBusy(null);
    }
  }

  async function submitAttempt() {
    setBusy("attempt");
    try {
      const result = await apiFetch<GrantAttemptResult>(
        `/api/exams/${examId}/students/${studentId}/grant-attempt`,
        {
          method: "POST",
          body: JSON.stringify({ reason: reason.trim() || null }),
        }
      );
      toast.success(
        `Bonus attempt unlocked for ${studentName} (${result.bonusAttempts} bonus attempt${result.bonusAttempts === 1 ? "" : "s"} granted)`
      );
      setAttemptOpen(false);
      await onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not unlock bonus attempt");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className={cn("flex flex-wrap items-center gap-1.5", compact && "w-full")}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(compact && "h-7 flex-1 text-xs")}
          disabled={busy !== null}
          aria-label={`Grant extra time to ${studentName}`}
          onClick={openExtra}
        >
          {busy === "extra" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
          + Extra Time
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(compact && "h-7 flex-1 text-xs")}
          disabled={busy !== null}
          aria-label={`Unlock bonus attempt for ${studentName}`}
          onClick={openAttempt}
        >
          {busy === "attempt" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
          Unlock Bonus Attempt
        </Button>
      </div>

      <Dialog
        open={extraOpen}
        onOpenChange={(open) => {
          if (!open && busy === null) setExtraOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Grant Extra Time · {studentName}</DialogTitle>
            <DialogDescription>
              Adds minutes to the student&apos;s active attempt deadline. Requires an in-progress attempt for this exam.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void submitExtra(e)} className="space-y-4">
            <div className="space-y-2">
              <Label>Quick presets</Label>
              <div className="flex flex-wrap gap-2">
                {MINUTE_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={minutes === String(preset) ? "default" : "outline"}
                    aria-label={`Preset ${preset} extra minutes`}
                    aria-pressed={minutes === String(preset)}
                    disabled={busy !== null}
                    onClick={() => setMinutes(String(preset))}
                  >
                    +{preset} min
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="extra-minutes">Custom minutes (1–240)</Label>
              <Input
                id="extra-minutes"
                type="number"
                min={1}
                max={240}
                step={1}
                value={minutes}
                disabled={busy !== null}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="extra-note">Note (optional)</Label>
              <Textarea
                id="extra-note"
                rows={2}
                value={extraNote}
                disabled={busy !== null}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder="e.g. Approved due to connectivity issue…"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setExtraOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy !== null}>
                {busy === "extra" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                Grant Extra Time
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={attemptOpen}
        onOpenChange={(open) => {
          if (!open && busy === null) setAttemptOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unlock Bonus Attempt · {studentName}</DialogTitle>
            <DialogDescription>
              Grants one additional attempt and clears any in-progress attempt so the student can start fresh.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="bonus-reason">Reason (optional)</Label>
              <Textarea
                id="bonus-reason"
                rows={3}
                value={reason}
                disabled={busy !== null}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Approved retry after power outage…"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setAttemptOpen(false)}>
                Cancel
              </Button>
              <Button type="button" disabled={busy !== null} onClick={() => void submitAttempt()}>
                {busy === "attempt" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
                Unlock Bonus Attempt
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
