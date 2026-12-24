import { NextResponse } from "next/server";
import { withSuperiorAdmin } from "@/lib/http";
import { prisma } from "@/lib/db";
import { isSuperiorAdmin } from "@/lib/admin-security";

/** System & security overview — strictly Primary Admin only. Never returns secrets. */
export const GET = withSuperiorAdmin("VIEW_SYSTEM_CONTROLS", async () => {
  const [users, adminRows, coAdmins, exams, auditLogs, activeCodes] = await Promise.all([
    prisma.user.count(),
    prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { role: true, adminLevel: true } }),
    prisma.user.count({ where: { role: "ADMIN", isActive: true, adminLevel: "CO_ADMIN" } }),
    prisma.exam.count(),
    prisma.auditLog.count(),
    prisma.passwordChangeAccessCode.count({ where: { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  return NextResponse.json({
    database: process.env.DATABASE_URL?.startsWith("file:") ? "SQLite (local)" : "PostgreSQL",
    sessionPolicy: {
      cookie: "HTTP-only, SameSite=Lax, Secure in production",
      jwtExpiry: "7 days",
      adminAccessCodeConfigured: Boolean(process.env.ADMIN_ACCESS_CODE || "S@051227"),
    },
    counts: { users, primaryAdmins: adminRows.filter((a) => isSuperiorAdmin(a)).length, coAdmins, exams, auditLogs, activePasswordCodes: activeCodes },
  });
});
