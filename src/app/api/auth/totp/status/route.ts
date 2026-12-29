import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { prisma } from "@/lib/db";
import { parseRecoveryCodeHashes } from "@/lib/totp";

/** Safe enrollment status for Student/Faculty profile UI; never returns the secret or hashes. */
export const GET = withAuth(["STUDENT", "FACULTY"], async (_request, _ctx, actor) => {
  const user = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { totpEnabled: true, recoveryCodeHashes: true },
  });
  return NextResponse.json({
    enabled: Boolean(user?.totpEnabled),
    recoveryCodesRemaining: parseRecoveryCodeHashes(user?.recoveryCodeHashes).length,
  });
});
