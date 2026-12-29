import { prisma } from "@/lib/db";
import { logAudit } from "@/services/audit.service";

/** Max 5 failed reset attempts per 15 minutes per user/IP (also enforced durably via AuditLog). */
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

const buckets = new Map<string, { count: number; resetAt: number }>();

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function bucketCount(key: string, now: number): number {
  const state = buckets.get(key);
  if (!state || state.resetAt <= now) {
    buckets.delete(key);
    return 0;
  }
  return state.count;
}

function incrementBucket(key: string, now: number): number {
  const count = bucketCount(key, now) + 1;
  buckets.set(key, { count, resetAt: now + WINDOW_MS });
  return count;
}

function clearBucket(key: string) {
  buckets.delete(key);
}

/** Returns true when the caller has exceeded the rate limit. */
export async function isTotpResetRateLimited(userId: string, ip: string): Promise<boolean> {
  const now = Date.now();
  const durableFailures = await prisma.auditLog.count({
    where: {
      actorId: userId,
      action: "PASSWORD_RESET_TOTP_FAILED",
      createdAt: { gte: new Date(now - WINDOW_MS) },
    },
  });
  return Math.max(
    durableFailures,
    bucketCount(`user:${userId}`, now),
    bucketCount(`ip:${ip}`, now)
  ) >= MAX_ATTEMPTS;
}

export async function recordTotpResetFailure(userId: string, ip: string, reason: string): Promise<void> {
  const now = Date.now();
  incrementBucket(`user:${userId}`, now);
  incrementBucket(`ip:${ip}`, now);
  await logAudit({
    actorId: userId,
    action: "PASSWORD_RESET_TOTP_FAILED",
    targetType: "User",
    targetId: userId,
    reason,
    details: { ip, at: new Date().toISOString() },
  });
}

export function clearTotpResetRateLimit(userId: string, ip: string): void {
  clearBucket(`user:${userId}`);
  clearBucket(`ip:${ip}`);
}
