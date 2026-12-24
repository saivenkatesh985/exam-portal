import { NextResponse } from "next/server";
import { withSuperiorAdmin } from "@/lib/http";
import { prisma } from "@/lib/db";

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
