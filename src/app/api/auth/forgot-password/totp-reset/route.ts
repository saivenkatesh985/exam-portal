import { NextResponse } from "next/server";
import { parseJson } from "@/lib/http";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { totpResetSchema } from "@/lib/validation";
import { logAudit } from "@/services/audit.service";
import {
  currentTotpStep,
  decryptTotpSecret,
  findRecoveryCodeIndex,
  parseRecoveryCodeHashes,
  verifyTotpCode,
} from "@/lib/totp";
import {
  clientIp,
  clearTotpResetRateLimit,
  isTotpResetRateLimited,
  recordTotpResetFailure,
} from "@/lib/totp-rate-limit";

const SAFE_NO_TOTP =
  "Authenticator App is not linked to this account or the account could not be found. Contact your Admin or Co-Admin for a temporary password reset.";
const SAFE_ADMIN =
  "Administrator accounts cannot use Authenticator App self-service reset. Contact your Primary Admin or Co-Admin.";
const RATE_MESSAGE = "Too many reset attempts. Please wait 15 minutes before trying again.";

/** Zero-email self-service password reset for Student/Faculty with TOTP or a one-time recovery code. */
export async function POST(request: Request) {
  const ip = clientIp(request);
  let actorKey = `ip:${ip}`;
  try {
    const input = await parseJson(request, totpResetSchema);
    const identifier = input.identifier.trim();
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier.toLowerCase() },
          { rollNo: identifier.toUpperCase() },
          { employeeId: identifier.toUpperCase() },
        ],
      },
      select: {
        id: true,
        email: true,
        role: true,
        adminLevel: true,
        isActive: true,
        totpEnabled: true,
        totpSecretEnc: true,
        totpLastStep: true,
        recoveryCodeHashes: true,
      },
    });
    actorKey = user?.id ?? `ip:${ip}`;

    if (await isTotpResetRateLimited(actorKey, ip)) {
      return NextResponse.json({ error: RATE_MESSAGE }, { status: 429 });
    }

    // Primary Admin and Co-Admin are strictly excluded from this flow, enrolled or not.
    if (user && (user.role === "ADMIN" || user.role === "SUPER_ADMIN" || user.adminLevel === "CO_ADMIN")) {
      await recordTotpResetFailure(user.id, ip, "TOTP_RESET_ADMIN_BLOCKED");
      return NextResponse.json({ error: SAFE_ADMIN }, { status: 403 });
    }

    if (!user || !user.isActive || !user.totpEnabled || !user.totpSecretEnc) {
      if (user) {
        await recordTotpResetFailure(user.id, ip, "TOTP_RESET_NO_ENROLLMENT");
      }
      return NextResponse.json({ error: SAFE_NO_TOTP }, { status: 400 });
    }

    const code = input.code.trim();
    const passwordHash = await hashPassword(input.newPassword);
    const isTotpCode = /^\d{6}$/.test(code);

    if (isTotpCode) {
      const secret = decryptTotpSecret(user.totpSecretEnc);
      const verification = verifyTotpCode(secret, code, user.totpLastStep);
      if (!verification.valid || verification.timeStep == null) {
        await recordTotpResetFailure(user.id, ip, "TOTP_RESET_INVALID_OR_REPLAYED_CODE");
        return NextResponse.json(
          { error: "Invalid or already used Authenticator code. Wait for the next 6-digit code and try again." },
          { status: 400 }
        );
      }
      // Conditional update guarantees the same 30s step cannot be consumed twice concurrently.
      const updated = await prisma.user.updateMany({
        where: { id: user.id, totpEnabled: true, totpLastStep: user.totpLastStep },
        data: { passwordHash, mustChangePassword: false, totpLastStep: verification.timeStep },
      });
      if (updated.count !== 1) {
        await recordTotpResetFailure(user.id, ip, "TOTP_RESET_CONCURRENT_REPLAY");
        return NextResponse.json({ error: "This code was already used. Wait for the next code." }, { status: 409 });
      }
      await logAudit({
        actorId: user.id,
        action: "PASSWORD_RESET_TOTP_COMPLETED",
        targetType: "User",
        targetId: user.id,
        details: { method: "TOTP", timeStep: verification.timeStep, ip, at: new Date().toISOString() },
      });
      clearTotpResetRateLimit(user.id, ip);
      return NextResponse.json({ ok: true, method: "TOTP" });
    }

    // One-time recovery code (SHA-256 hashed at rest).
    const hashes = parseRecoveryCodeHashes(user.recoveryCodeHashes);
    const matchIndex = findRecoveryCodeIndex(hashes, code);
    if (matchIndex < 0) {
      await recordTotpResetFailure(user.id, ip, "TOTP_RESET_INVALID_RECOVERY_CODE");
      return NextResponse.json(
        { error: "Invalid or already used recovery code. Enter a 6-digit Authenticator code or an unused recovery code." },
        { status: 400 }
      );
    }
    const remaining = hashes.filter((_, i) => i !== matchIndex);
    const updated = await prisma.user.updateMany({
      where: { id: user.id, recoveryCodeHashes: user.recoveryCodeHashes },
      data: {
        passwordHash,
        mustChangePassword: false,
        recoveryCodeHashes: JSON.stringify(remaining),
        totpLastStep: currentTotpStep(),
      },
    });
    if (updated.count !== 1) {
      await recordTotpResetFailure(user.id, ip, "TOTP_RESET_RECOVERY_RACE");
      return NextResponse.json({ error: "This recovery code was already used. Try another code." }, { status: 409 });
    }
    await logAudit({
      actorId: user.id,
      action: "PASSWORD_RESET_TOTP_COMPLETED",
      targetType: "User",
      targetId: user.id,
      details: { method: "RECOVERY_CODE", recoveryCodesRemaining: remaining.length, ip, at: new Date().toISOString() },
    });
    clearTotpResetRateLimit(user.id, ip);
    return NextResponse.json({ ok: true, method: "RECOVERY_CODE", recoveryCodesRemaining: remaining.length });
  } catch (error) {
    if (actorKey && !actorKey.startsWith("ip:")) {
      await recordTotpResetFailure(actorKey, ip, "TOTP_RESET_ERROR").catch(() => {});
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    if (typeof error === "object" && error !== null && "issues" in error) {
      return NextResponse.json({ error: "Please check the form fields and try again." }, { status: 400 });
    }
    console.error("[TOTP RESET ERROR]", error);
    return NextResponse.json({ error: "Could not complete the password reset. Please try again." }, { status: 500 });
  }
}
