import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { AuthUser } from "@/lib/auth";

export async function logAudit(params: {
  actor?: AuthUser;
  actorId?: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  details?: unknown;
}) {
  try {
    return await prisma.auditLog.create({
      data: {
        actorId: params.actor?.id ?? params.actorId ?? "",
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId,
        reason: params.reason ?? null,
        details: (params.details ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    // Auditing must not break the underlying business transaction under transient DB contention.
    console.error("[AUDIT ERROR]", error);
    return null;
  }
}
