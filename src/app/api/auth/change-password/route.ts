import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { HttpError, parseJson, withAuth } from "@/lib/http";
import { postAuthRedirect } from "@/lib/rbac";
import { changePasswordSchema } from "@/lib/validation";
import { logAudit } from "@/services/audit.service";

export const POST = withAuth(undefined, async (request, _ctx, actor) => {
  const input = await parseJson(request, changePasswordSchema);
  const record = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { id: true, passwordHash: true, role: true, totpEnabled: true },
  });
  if (!record) throw new HttpError(404, "User account not found");

  const valid = await verifyPassword(input.currentPassword, record.passwordHash);
  if (!valid) {
    throw new HttpError(400, "Current password is incorrect");
  }
  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, "New password must be different from your current password");
  }

  await prisma.user.update({
    where: { id: actor.id },
    data: {
      passwordHash: await hashPassword(input.newPassword),
      mustChangePassword: false,
    },
  });

  await logAudit({
    actor,
    action: "PASSWORD_CHANGE",
    targetType: "User",
    targetId: actor.id,
    details: { selfService: true },
  });

  return NextResponse.json({
    ok: true,
    redirectTo: postAuthRedirect({ role: actor.role, totpEnabled: record.totpEnabled }),
  });
});
