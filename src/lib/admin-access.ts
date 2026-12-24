import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";

export { isCoAdmin, isPrimaryAdmin, isSuperiorAdmin } from "@/lib/admin-security";

/** Server-only. Never import this into a Client Component or return the code in any response. */
const DEFAULT_ADMIN_ACCESS_CODE = "S@051227";
const MAX_FAILURES = 5;
const WINDOW_MS = 10 * 60 * 1000;

const failures = new Map<string, { count: number; resetAt: number }>();

function expectedCode(): string {
  return (process.env.ADMIN_ACCESS_CODE || DEFAULT_ADMIN_ACCESS_CODE).trim();
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export interface AdminAccessCheck {
  ok: boolean;
  status?: number;
  error?: string;
}

/** Constant-time comparison, per-actor/IP rate limit, and AuditLog entry for every attempt. */
export async function verifyAdminAccessCode(params: {
  code?: string | null;
  actorId: string;
  ip?: string;
  context: string;
}): Promise<AdminAccessCheck> {
  const key = params.actorId || params.ip || "unknown";
  const now = Date.now();
  const state = failures.get(key);
  if (state && state.resetAt > now && state.count >= MAX_FAILURES) {
    await logAttempt(params.actorId, "ADMIN_ACCESS_CODE_RATE_LIMITED", params.context);
    return { ok: false, status: 429, error: "Too many failed access-code attempts. Please try again in 10 minutes." };
  }

  const provided = typeof params.code === "string" ? params.code.trim() : "";
  const ok = provided.length > 0 && safeEqual(provided, expectedCode());

  if (ok) {
    failures.delete(key);
    await logAttempt(params.actorId, "ADMIN_ACCESS_CODE_VERIFIED", params.context);
    return { ok: true };
  }

  const count = state && state.resetAt > now ? state.count + 1 : 1;
  failures.set(key, { count, resetAt: now + WINDOW_MS });
  await logAttempt(params.actorId, "ADMIN_ACCESS_CODE_FAILED", params.context);
  return { ok: false, status: 403, error: "Invalid or missing Admin Access Code. This action is not permitted." };
}

async function logAttempt(actorId: string, action: string, context: string) {
  try {
    const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { id: true } });
    if (!actor) return;
    await prisma.auditLog.create({
      data: {
        actorId,
        action,
        targetType: "AdminAccessCode",
        targetId: actorId,
        details: { context, at: new Date().toISOString() },
      },
    });
  } catch {
    // Auditing must never break the access check itself.
  }
}
