import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { bulkTempPasswordSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireSuperiorAdmin } from "@/lib/admin-security";
import { verifyAdminAccessCode } from "@/lib/admin-access";
import { logAudit } from "@/services/audit.service";

/** Primary Admin only: set one temporary password for all Students, Faculty or Co-Admins at once. */
export const POST = withAuth(["ADMIN"], async (request, _ctx, actor) => {
  const input = await request.json().then((b) => bulkTempPasswordSchema.parse(b));
  await requireSuperiorAdmin(actor, "BULK_TEMP_PASSWORD");

  const keyCheck = await verifyAdminAccessCode({
    code: input.adminAccessCode,
    actorId: actor.id,
    context: "BULK_TEMP_PASSWORD",
  });
  if (!keyCheck.ok) {
    return NextResponse.json({ error: keyCheck.error }, { status: keyCheck.status ?? 403 });
  }

  const where =
    input.group === "CO_ADMIN"
      ? { role: "ADMIN", adminLevel: "CO_ADMIN", isActive: true }
      : { role: input.group, isActive: true };

  const passwordHash = await hashPassword(input.password.trim());
  const result = await prisma.user.updateMany({
    where,
    data: { passwordHash, mustChangePassword: true },
  });

  await logAudit({
    actor,
    action: "BULK_TEMP_PASSWORD_SET",
    targetType: "User",
    targetId: `${input.group}_ALL`,
    details: { group: input.group, count: result.count, at: new Date().toISOString() },
  });

  return NextResponse.json({
    group: input.group,
    updatedCount: result.count,
    passwordStatus: "temporary_password_set",
  });
});
