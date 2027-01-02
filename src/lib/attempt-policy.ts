import type { AttemptScorePolicy, TimingMode } from "@/lib/validation";

export interface PolicyAttempt {
  id: string;
  attemptNumber: number;
  status: string;
  totalScore: number;
  submittedAt: Date | string | null;
  startedAt: Date | string;
}

export interface PolicyExam {
  durationMinutes: number;
  endTime: Date | string;
  startTime?: Date | string;
  timingMode?: string | null;
  accessKeyIssuedAt?: Date | string | null;
  accessKeyValidMinutes?: number | null;
}

/** Access code is valid for accessKeyValidMinutes (default 30) from issue; <=0 means no expiry. */
export function accessKeyExpiry(exam: Pick<PolicyExam, "accessKeyIssuedAt" | "accessKeyValidMinutes">): Date | null {
  if (!exam.accessKeyIssuedAt) return null;
  const minutes = exam.accessKeyValidMinutes ?? 30;
  if (minutes <= 0) return null;
  return new Date(new Date(exam.accessKeyIssuedAt).getTime() + minutes * 60 * 1000);
}

export function isAccessKeyExpired(
  exam: Pick<PolicyExam, "accessKeyIssuedAt" | "accessKeyValidMinutes">,
  now = Date.now()
): boolean {
  const expiry = accessKeyExpiry(exam);
  return Boolean(expiry && now > expiry.getTime());
}

/**
 * Authoritative deadline including timing mode, granted late access, and extra time.
 * - DURATION : startedAt + durationMinutes + extraMinutes (no window expiry)
 * - WINDOW   : endTime + extraMinutes
 * - BOTH     : min(startedAt + durationMinutes, endTime) + extraMinutes (default)
 * - Granted late access after window end falls back to duration-only so the student gets full time.
 */
export function computeAttemptDeadline(
  attempt: { startedAt: Date | string; extraMinutes?: number | null },
  exam: PolicyExam,
  accessGranted = false
): Date {
  const started = new Date(attempt.startedAt).getTime();
  const extraMs = Math.max(0, Number(attempt.extraMinutes) || 0) * 60 * 1000;
  const mode = (exam.timingMode || "BOTH").toUpperCase() as TimingMode;
  const durationEnd = started + Number(exam.durationMinutes) * 60 * 1000;
  const windowEnd = new Date(exam.endTime).getTime();

  let base: number;
  switch (mode) {
    case "DURATION":
      base = durationEnd;
      break;
    case "WINDOW":
      base = accessGranted && started > windowEnd ? durationEnd : windowEnd;
      break;
    case "BOTH":
    default:
      base = accessGranted && started > windowEnd ? durationEnd : Math.min(durationEnd, windowEnd);
      break;
  }
  return new Date(base + extraMs);
}

/** Selects the headline attempt according to the exam's attemptScorePolicy. */
export function selectHeadlineAttempt<T extends PolicyAttempt>(
  attempts: T[],
  policy: string | null | undefined
): T | null {
  const completed = attempts.filter((a) => a.status !== "IN_PROGRESS");
  if (completed.length === 0) return null;
  const rule = (policy || "LATEST").toUpperCase() as AttemptScorePolicy;
  const sorted = [...completed].sort((a, b) => {
    switch (rule) {
      case "HIGHEST":
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return a.attemptNumber - b.attemptNumber;
      case "FIRST":
        return a.attemptNumber - b.attemptNumber;
      case "LATEST":
      default:
        return b.attemptNumber - a.attemptNumber;
    }
  });
  return sorted[0];
}

/** Number of attempts a student is allowed, accounting for granted bonus attempts. */
export function allowedAttempts(maxAttempts: number | null | undefined, bonusAttempts = 0): number | null {
  if (maxAttempts === null || maxAttempts === undefined) return null; // unlimited
  return Math.max(0, maxAttempts + Math.max(0, bonusAttempts));
}
