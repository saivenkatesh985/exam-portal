import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type TimingModeValue = "DURATION" | "WINDOW" | "BOTH";
export type AttemptScorePolicyValue = "LATEST" | "HIGHEST" | "FIRST";

const TIMING_LABELS: Record<TimingModeValue, string> = {
  BOTH: "Duration & Window",
  DURATION: "Duration Only",
  WINDOW: "Window Only",
};

const TIMING_DESCRIPTIONS: Record<TimingModeValue, string> = {
  BOTH: "Deadline = min(start + duration, window end) + extra time",
  DURATION: "Deadline = start + duration + extra time (no window cut-off)",
  WINDOW: "Deadline = window end + extra time",
};

const POLICY_LABELS: Record<AttemptScorePolicyValue, string> = {
  LATEST: "Latest",
  HIGHEST: "Highest",
  FIRST: "First",
};

export function attemptLimitLabel(maxAttempts: number | null | undefined): string {
  if (maxAttempts === null) return "Unlimited attempts";
  const limit = maxAttempts ?? 1;
  return limit === 1 ? "1 attempt" : `Up to ${limit} attempts`;
}

export function scorePolicyLabel(policy: string | null | undefined): string {
  const key = (policy ?? "LATEST").toUpperCase() as AttemptScorePolicyValue;
  return POLICY_LABELS[key] ?? "Latest";
}

export function timingModeLabel(mode: string | null | undefined): string {
  const key = (mode ?? "BOTH").toUpperCase() as TimingModeValue;
  return TIMING_LABELS[key] ?? TIMING_LABELS.BOTH;
}

export function timingModeDescription(mode: string | null | undefined): string {
  const key = (mode ?? "BOTH").toUpperCase() as TimingModeValue;
  return TIMING_DESCRIPTIONS[key] ?? TIMING_DESCRIPTIONS.BOTH;
}

export function ExamPolicyBadges({
  timingMode,
  maxAttempts,
  attemptScorePolicy,
  showTiming = true,
  className,
}: {
  timingMode?: string | null;
  maxAttempts?: number | null;
  attemptScorePolicy?: string | null;
  showTiming?: boolean;
  className?: string;
}) {
  const allowsMultiple = maxAttempts === null || (maxAttempts ?? 1) > 1;
  const timing = (timingMode ?? "BOTH").toUpperCase() as TimingModeValue;

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <Badge variant={allowsMultiple ? "info" : "secondary"}>{attemptLimitLabel(maxAttempts)}</Badge>
      {allowsMultiple && (
        <Badge
          variant="outline"
          title="Which attempt determines the student's final score"
        >
          Final score: {scorePolicyLabel(attemptScorePolicy)}
        </Badge>
      )}
      {showTiming && (
        <Badge variant="outline" title={TIMING_DESCRIPTIONS[timing] ?? TIMING_DESCRIPTIONS.BOTH}>
          {TIMING_LABELS[timing] ?? TIMING_LABELS.BOTH}
        </Badge>
      )}
    </span>
  );
}

export function AttemptBadges({
  attemptNumber,
  extraMinutes,
  extraTimeNote,
  attemptCount,
  maxAttempts,
  attemptScorePolicy,
  className,
}: {
  attemptNumber?: number | null;
  extraMinutes?: number | null;
  extraTimeNote?: string | null;
  attemptCount?: number | null;
  maxAttempts?: number | null;
  attemptScorePolicy?: string | null;
  className?: string;
}) {
  const showCount = typeof attemptCount === "number" && attemptCount > 0;
  const countText =
    typeof maxAttempts === "number" && maxAttempts > 1
      ? `${attemptCount} / ${maxAttempts} attempts`
      : `${attemptCount} ${attemptCount === 1 ? "attempt" : "attempts"}`;

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      {typeof attemptNumber === "number" && (
        <Badge variant="info">Attempt #{attemptNumber}</Badge>
      )}
      {typeof extraMinutes === "number" && extraMinutes > 0 && (
        <Badge variant="warning" title={extraTimeNote?.trim() || "Extra time granted"}>
          Extra +{extraMinutes}m
        </Badge>
      )}
      {showCount && (
        <Badge
          variant="secondary"
          title={
            attemptScorePolicy
              ? `Final score uses ${scorePolicyLabel(attemptScorePolicy).toLowerCase()} attempt`
              : undefined
          }
        >
          {countText}
        </Badge>
      )}
    </span>
  );
}
