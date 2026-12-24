import { describe, expect, it } from "vitest";
import { allowedAttempts, computeAttemptDeadline, selectHeadlineAttempt } from "@/lib/attempt-policy";

const startedAt = new Date("2026-12-01T09:00:00Z");
const endTime = new Date("2026-12-01T10:00:00Z");
const exam = { durationMinutes: 90, endTime, timingMode: "BOTH" };

describe("computeAttemptDeadline", () => {
  it("BOTH uses min(duration, window)", () => {
    expect(computeAttemptDeadline({ startedAt, extraMinutes: 0 }, exam).toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });

  it("DURATION ignores the window and adds extraMinutes", () => {
    const d = computeAttemptDeadline({ startedAt, extraMinutes: 10 }, { ...exam, timingMode: "DURATION" });
    expect(d.toISOString()).toBe("2026-12-01T10:40:00.000Z");
  });

  it("WINDOW uses endTime plus extraMinutes", () => {
    const d = computeAttemptDeadline({ startedAt, extraMinutes: 15 }, { ...exam, timingMode: "WINDOW" });
    expect(d.toISOString()).toBe("2026-12-01T10:15:00.000Z");
  });

  it("BOTH adds extraMinutes on top of the min deadline", () => {
    const d = computeAttemptDeadline({ startedAt, extraMinutes: 10 }, exam);
    expect(d.toISOString()).toBe("2026-12-01T10:10:00.000Z");
  });
});

describe("selectHeadlineAttempt", () => {
  const attempts = [
    { id: "a1", attemptNumber: 1, status: "GRADED", totalScore: 12, startedAt, submittedAt: new Date("2026-12-01T09:30:00Z") },
    { id: "a2", attemptNumber: 2, status: "GRADED", totalScore: 9, startedAt, submittedAt: new Date("2026-12-01T09:50:00Z") },
    { id: "a3", attemptNumber: 3, status: "IN_PROGRESS", totalScore: 0, startedAt, submittedAt: null },
  ];

  it("LATEST picks the highest-numbered completed attempt", () => {
    expect(selectHeadlineAttempt(attempts, "LATEST")?.id).toBe("a2");
  });
  it("HIGHEST picks the best score", () => {
    expect(selectHeadlineAttempt(attempts, "HIGHEST")?.id).toBe("a1");
  });
  it("FIRST picks the first completed attempt", () => {
    expect(selectHeadlineAttempt(attempts, "FIRST")?.id).toBe("a1");
  });
  it("ignores in-progress attempts", () => {
    expect(selectHeadlineAttempt([attempts[2]], "LATEST")).toBeNull();
  });
});

describe("allowedAttempts", () => {
  it("returns null for unlimited", () => {
    expect(allowedAttempts(null, 0)).toBeNull();
  });
  it("adds bonus attempts to maxAttempts", () => {
    expect(allowedAttempts(2, 1)).toBe(3);
    expect(allowedAttempts(1, 0)).toBe(1);
  });
});
