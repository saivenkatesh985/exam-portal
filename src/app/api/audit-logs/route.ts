import { NextResponse } from "next/server";
import { withSuperiorAdmin } from "@/lib/http";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logAudit } from "@/services/audit.service";

/** Full security audit log is strictly Primary Admin only (never Co-Admin). */
export const GET = withSuperiorAdmin("VIEW_FULL_AUDIT_LOG", async (request) => {
  const limit = Math.min(200, Number(new URL(request.url).searchParams.get("limit") || 50));
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { actor: { select: { id: true, name: true, email: true, role: true, adminLevel: true } } },
  });
  return NextResponse.json(logs);
});

const clearSchema = z.object({
  clearAll: z.boolean().optional(),
  ids: z.array(z.string().min(1)).max(500).optional(),
});

/** Clear selected or all audit entries — Primary Admin only, audited after deletion. */
export const DELETE = withSuperiorAdmin("CLEAR_AUDIT_LOG", async (request, _ctx, actor) => {
  const body = await request.json().then((b) => clearSchema.parse(b));
  let deletedCount = 0;
  let mode: "ALL" | "SELECTED" = "SELECTED";

  if (body.clearAll) {
    mode = "ALL";
    const res = await prisma.auditLog.deleteMany({});
    deletedCount = res.count;
  } else if (body.ids?.length) {
    const res = await prisma.auditLog.deleteMany({ where: { id: { in: body.ids } } });
    deletedCount = res.count;
  } else {
    return NextResponse.json({ error: "Provide ids or clearAll: true" }, { status: 400 });
  }

  await logAudit({
    actor,
    action: "AUDIT_LOG_CLEARED",
    targetType: "AuditLog",
    targetId: actor.id,
    details: { mode, deletedCount, at: new Date().toISOString() },
  });

  return NextResponse.json({ deletedCount, mode });
});
