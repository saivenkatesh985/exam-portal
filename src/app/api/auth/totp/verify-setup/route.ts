import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { parseJson } from "@/lib/http";
import { totpSetupVerifySchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { logAudit } from "@/services/audit.service";
import {
  encryptTotpSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  verifyTotpCode,
} from "@/lib/totp";

/** Verifies the first 6-digit code, enables TOTP, and returns one-time recovery codes exactly once. */
export const POST = withAuth(["STUDENT", "FACULTY"], async (request, _ctx, actor) => {
  const { secret, code } = await parseJson(request, totpSetupVerifySchema);
  if (!/^[A-Z2-7]+=*$/i.test(secret)) {
    return NextResponse.json({ error: "Invalid Authenticator setup key" }, { status: 400 });
  }
  const verification = verifyTotpCode(secret, code);
  if (!verification.valid) {
    return NextResponse.json(
      { error: "That code did not match. Check your device clock and try the current 6-digit code." },
      { status: 400 }
    );
  }

  const recoveryCodes = generateRecoveryCodes(6);
  const recoveryCodeHashes = JSON.stringify(recoveryCodes.map(hashRecoveryCode));
  await prisma.user.update({
    where: { id: actor.id },
    data: {
      totpSecretEnc: encryptTotpSecret(secret),
      totpEnabled: true,
      totpLastStep: verification.timeStep,
      recoveryCodeHashes,
    },
  });

  await logAudit({
    actor,
    action: "TOTP_ENABLED",
    targetType: "User",
    targetId: actor.id,
    details: { recoveryCodesIssued: recoveryCodes.length, at: new Date().toISOString() },
  });

  return NextResponse.json({ enabled: true, recoveryCodes });
});
