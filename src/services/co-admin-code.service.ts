import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";
import { isPrimaryAdmin } from "@/lib/admin-access";
import { constantTimeHexEqual, generateSixDigitCode, hashSixDigitCode, normalizeSixDigitCode } from "@/lib/co-admin-code";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { coAdminCodeIssueSchema } from "@/lib/validation";

type IssueInput = z.infer<typeof coAdminCodeIssueSchema>;
const ALLOWED_ROLES = ["FACULTY", "STUDENT"];

function assertPrimaryAdmin(actor: AuthUser) {
  if (!isPrimaryAdmin(actor)) {
    throw new HttpError(403, "Only a Primary Administrator can manage Co-Admin password codes");
  }
}

export async function issueCoAdminCode(input: IssueInput, actor: AuthUser) {
  assertPrimaryAdmin(actor);
  const coAdmin = await prisma.user.findUnique({ where: { id: input.coAdminId } });
  if (!coAdmin || !coAdmin.isActive || coAdmin.role !== "ADMIN" || coAdmin.adminLevel !== "CO_ADMIN") {
    throw new HttpError(400, "Selected user is not an active Co-Admin");
  }
  if (input.targetUserId) {
    const target = await prisma.user.findUnique({ where: { id: input.targetUserId }, select: { id: true, role: true } });
    if (!target || !ALLOWED_ROLES.includes(target.role)) {
      throw new HttpError(400, "Target user must be an active Faculty or Student account");
    }
  }
  const ttlMinutes = Math.min(60, Math.max(1, Number(input.ttlMinutes ?? 15)));
  const code = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

  const record = await prisma.$transaction(async (tx) => {
    // Supersede prior unused codes for this Co-Admin / target pair.
    await tx.passwordChangeAccessCode.updateMany({
      where: {
        issuedToCoAdminId: coAdmin.id,
        targetUserId: input.targetUserId ?? null,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return tx.passwordChangeAccessCode.create({
      data: {
        codeHash: hashSixDigitCode(code),
        codeLast4: code.slice(-4),
        generatedById: actor.id,
        issuedToCoAdminId: coAdmin.id,
        targetUserId: input.targetUserId ?? null,
        allowedRoles: ALLOWED_ROLES as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
    });
  });

  await logAudit({
    actor,
    action: "CO_ADMIN_CODE_GENERATED",
    targetType: "User",
    targetId: coAdmin.id,
    details: {
      codeId: record.id,
      targetUserId: record.targetUserId,
      expiresAt: record.expiresAt.toISOString(),
      codeLast4: record.codeLast4,
    },
  });

  // Plaintext returned exactly once (never stored, never returned by list).
  return {
    id: record.id,
    code,
    codeLast4: record.codeLast4,
    expiresAt: record.expiresAt.toISOString(),
    issuedToCoAdminId: record.issuedToCoAdminId,
    targetUserId: record.targetUserId,
  };
}

export async function listCoAdminCodes(actor: AuthUser) {
  assertPrimaryAdmin(actor);
  const rows = await prisma.passwordChangeAccessCode.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      issuedToCoAdmin: { select: { id: true, name: true, email: true, rollNo: true } },
      generatedBy: { select: { id: true, name: true, email: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    codeLast4: r.codeLast4,
    generatedById: r.generatedById,
    generatedBy: r.generatedBy,
    issuedToCoAdminId: r.issuedToCoAdminId,
    issuedToCoAdmin: r.issuedToCoAdmin,
    targetUserId: r.targetUserId,
    expiresAt: r.expiresAt,
    usedAt: r.usedAt,
    revokedAt: r.revokedAt,
    attemptsUsed: r.attemptsUsed,
    maxAttempts: r.maxAttempts,
    createdAt: r.createdAt,
    status: r.usedAt ? "USED" : r.revokedAt ? "REVOKED" : r.expiresAt <= new Date() ? "EXPIRED" : "ACTIVE",
  }));
}

export async function revokeCoAdminCode(id: string, actor: AuthUser) {
  assertPrimaryAdmin(actor);
  const row = await prisma.passwordChangeAccessCode.findUnique({ where: { id } });
  if (!row) throw new HttpError(404, "Access code not found");
  if (row.usedAt || row.revokedAt) throw new HttpError(400, "Code is already used or revoked");
  await prisma.passwordChangeAccessCode.update({ where: { id }, data: { revokedAt: new Date() } });
  await logAudit({ actor, action: "CO_ADMIN_CODE_REVOKED", targetType: "User", targetId: row.issuedToCoAdminId, details: { codeId: id } });
  return { id, revoked: true };
}

/** Verifies a 6-digit code for a Co-Admin applying a password change to a Faculty/Student target. */
export async function verifyAndConsumeCoAdminCode(params: {
  code: unknown;
  coAdminId: string;
  targetUserId: string;
  targetRole: string;
  tx?: Prisma.TransactionClient;
}) {
  // Always use the global client (never a transaction client): calling global prisma
  // for auditing inside an interactive SQLite transaction deadlocks under connection_limit=1.
  const tx = prisma;
  if (!["FACULTY", "STUDENT"].includes(params.targetRole)) {
    throw new HttpError(403, "Co-Admins may only change Faculty or Student passwords with a temporary code");
  }
  const code = normalizeSixDigitCode(params.code);
  if (!code) {
    throw new HttpError(403, "A valid 6-digit temporary access code is required");
  }
  const now = new Date();
  const candidates = await tx.passwordChangeAccessCode.findMany({
    where: { issuedToCoAdminId: params.coAdminId, usedAt: null, revokedAt: null },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const failure = async (reason: string, codeId?: string) => {
    if (codeId) {
      await tx.passwordChangeAccessCode.update({
        where: { id: codeId },
        data: { attemptsUsed: { increment: 1 } },
      }).catch(() => {});
    }
    await logAudit({
      actorId: params.coAdminId,
      action: "CO_ADMIN_CODE_FAILED",
      targetType: "User",
      targetId: params.targetUserId,
      reason,
    }).catch(() => {});
    throw new HttpError(403, reason);
  };

  for (const candidate of candidates) {
    if (candidate.expiresAt <= now) {
      await failure("Temporary access code has expired");
    }
    if (candidate.attemptsUsed >= candidate.maxAttempts) {
      await failure("Temporary access code attempt limit reached", candidate.id);
    }
    if (!constantTimeHexEqual(hashSixDigitCode(code), candidate.codeHash)) {
      await failure("Invalid 6-digit temporary access code", candidate.id);
    }
    if (candidate.targetUserId && candidate.targetUserId !== params.targetUserId) {
      await failure("Temporary access code is locked to a different student or faculty", candidate.id);
    }
    // Atomically mark used so it cannot be replayed.
    const consumed = await tx.passwordChangeAccessCode.updateMany({
      where: { id: candidate.id, usedAt: null, revokedAt: null },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) await failure("Temporary access code has already been used");
    await logAudit({
      actorId: params.coAdminId,
      action: "CO_ADMIN_CODE_VERIFIED",
      targetType: "User",
      targetId: params.targetUserId,
      details: { codeId: candidate.id, codeLast4: candidate.codeLast4 },
    }).catch(() => {});
    return candidate.id;
  }
  await failure("No active 6-digit temporary access code found");
}
