import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";

export interface HierarchyUser {
  id?: string;
  name?: string;
  email?: string;
  role: string;
  adminLevel?: string | null;
  isPrimaryAdmin?: boolean;
}

/** True only for Primary/Root Admin (ADMIN / SUPER_ADMIN). NEVER true for CO_ADMIN. */
export function isSuperiorAdmin(user: HierarchyUser | null | undefined): boolean {
  if (!user) return false;
  if (user.isPrimaryAdmin === true) return true;
  if (isCoAdmin(user)) return false;
  return user.role === "ADMIN" || user.role === "SUPER_ADMIN";
}

/** True only for Co-Admin (role CO_ADMIN or ADMIN + adminLevel CO_ADMIN). */
export function isCoAdmin(user: HierarchyUser | null | undefined): boolean {
  if (!user) return false;
  return user.role === "CO_ADMIN" || (user.role === "ADMIN" && user.adminLevel === "CO_ADMIN");
}

export const isPrimaryAdmin = isSuperiorAdmin;

export function isAnyAdmin(user: HierarchyUser | null | undefined): boolean {
  return isSuperiorAdmin(user) || isCoAdmin(user);
}

/** Throws 403 and writes an AuditLog entry when the actor is not a superior Admin. */
export async function requireSuperiorAdmin(
  session: HierarchyUser | null | undefined,
  context = "SUPERIOR_ADMIN_ACTION"
): Promise<void> {
  if (isSuperiorAdmin(session)) return;
  await logAudit({
    actorId: session?.id,
    action: "SUPERIOR_ADMIN_REQUIRED",
    targetType: "AdminHierarchy",
    targetId: session?.id || "anonymous",
    reason: `Blocked non-superior admin from ${context}`,
  });
  throw new HttpError(403, "Only a Primary Administrator may perform this action");
}

export interface ModifyCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * Superior Admin: can manage anyone except deleting/deactivating the last active superior Admin.
 * Co-Admin: can ONLY manage FACULTY and STUDENT; never ADMIN / SUPER_ADMIN / CO_ADMIN,
 * never promote anyone to Admin, never remove/demote any Admin.
 */
export async function canModifyUser(
  actor: HierarchyUser | null | undefined,
  target: HierarchyUser,
  options: { destructive?: boolean; newRole?: string; newAdminLevel?: string | null } = {}
): Promise<ModifyCheck> {
  if (!isAnyAdmin(actor)) {
    return { allowed: false, reason: "Administrator privileges are required" };
  }

  if (isCoAdmin(actor)) {
    if (isAnyAdmin(target)) {
      return { allowed: false, reason: "Co-Admins cannot manage Administrator or Co-Admin accounts" };
    }
    if (options.newRole === "ADMIN" || options.newRole === "SUPER_ADMIN" || options.newRole === "CO_ADMIN") {
      return { allowed: false, reason: "Co-Admins cannot grant Administrator privileges" };
    }
    if (options.newAdminLevel === "SUPER_ADMIN" || options.newAdminLevel === "CO_ADMIN") {
      return { allowed: false, reason: "Co-Admins cannot grant Administrator privileges" };
    }
    return { allowed: true };
  }

  // Superior Admin: protect the last remaining active superior Admin.
  const targetIsSuperior = isSuperiorAdmin(target);
  if (targetIsSuperior && options.destructive) {
    const activeAdmins = await prisma.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { role: true, adminLevel: true },
    });
    const activeCount = activeAdmins.filter((a) => isSuperiorAdmin(a)).length;
    if (activeCount <= 1) {
      return { allowed: false, reason: "Cannot deactivate or remove the last remaining active Primary Administrator" };
    }
  }
  return { allowed: true };
}

/** Enforces canModifyUser, writing a CO_ADMIN_BLOCKED / ADMIN_REMOVAL_BLOCKED audit entry on denial. */
export async function assertCanModifyUser(
  actor: HierarchyUser | null | undefined,
  target: HierarchyUser,
  options: { destructive?: boolean; newRole?: string; newAdminLevel?: string | null; action?: string } = {}
): Promise<void> {
  const check = await canModifyUser(actor, target, options);
  if (check.allowed) return;
  await logAudit({
    actorId: actor?.id,
    action: isCoAdmin(actor) ? "CO_ADMIN_BLOCKED" : "ADMIN_REMOVAL_BLOCKED",
    targetType: "User",
    targetId: target.id || "unknown",
    reason: check.reason || "Blocked by hierarchy policy",
    details: { context: options.action || "MODIFY_USER" },
  });
  throw new HttpError(403, check.reason || "Action not permitted by the admin hierarchy");
}
