import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";
import { verifyAdminAccessCode } from "@/lib/admin-access";
import { assertCanModifyUser, isAnyAdmin, isCoAdmin, isSuperiorAdmin, requireSuperiorAdmin } from "@/lib/admin-security";
import { verifyAndConsumeCoAdminCode } from "@/services/co-admin-code.service";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { createUserSchema, importUsersSchema, updateUserSchema } from "@/lib/validation";

type CreateUserInput = z.infer<typeof createUserSchema>;
type UpdateUserInput = z.infer<typeof updateUserSchema>;
type ImportUsersInput = z.infer<typeof importUsersSchema>;

function assertAdmin(actor: AuthUser) {
  if (!isAnyAdmin(actor)) throw new HttpError(403, "Administrator access required");
}

async function requireAdminAccessCode(actor: AuthUser, input: { adminAccessCode?: string | null }, context: string) {
  void context;
  const check = await verifyAdminAccessCode({ code: input.adminAccessCode, actorId: actor.id, context });
  if (!check.ok) throw new HttpError(check.status ?? 403, check.error ?? "Admin Access Code required");
}

async function assertNotRemovingLastAdmin(target: { id: string; name: string; role: string; adminLevel?: string | null; isActive: boolean }, actor: AuthUser) {
  if (!isSuperiorAdmin(target) || !target.isActive) return;
  const activeAdminsList = await prisma.user.findMany({
    where: { role: "ADMIN", isActive: true },
    select: { role: true, adminLevel: true },
  });
  const activeAdmins = activeAdminsList.filter((a) => isSuperiorAdmin(a)).length;
  if (activeAdmins <= 1) {
    await logAudit({
      actor,
      action: "ADMIN_REMOVAL_BLOCKED",
      targetType: "User",
      targetId: target.id,
      reason: "Cannot deactivate or remove the last remaining active Admin",
    });
    throw new HttpError(403, "Cannot deactivate or remove the last remaining active Administrator");
  }
}

export async function listUsers(filters: { role?: string; classId?: string; isActive?: boolean; search?: string }) {
  const where: Prisma.UserWhereInput = {};
  if (filters.role) where.role = filters.role;
  if (typeof filters.isActive === "boolean") where.isActive = filters.isActive;
  if (filters.search) {
    where.OR = [
      { name: { contains: filters.search } },
      { email: { contains: filters.search } },
      { rollNo: { contains: filters.search } },
      { studentClass: { contains: filters.search } },
    ];
  }
  if (filters.classId) {
    where.enrollments = { some: { classId: filters.classId } };
  }

  const [users, classes] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        adminLevel: true,
        studentClass: true,
        employeeId: true,
        branch: true,
        section: true,
        year: true,
        semester: true,
        rollNo: true,
        mustChangePassword: true,
        isActive: true,
        createdAt: true,
        enrollments: {
          select: { roleInClass: true, classGroup: { select: { id: true, name: true, code: true } } },
        },
      },
    }),
    prisma.classGroup.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
  ]);
  return { users, classes };
}

export async function createUser(input: CreateUserInput, actor: AuthUser) {
  assertAdmin(actor);
  const role = input.role === "CO_ADMIN" ? "ADMIN" : input.role;
  const desiredLevel = input.adminLevel || input.adminTier || (input.role === "CO_ADMIN" ? "CO_ADMIN" : role === "ADMIN" ? "SUPER_ADMIN" : null);
  if (role === "ADMIN" || input.role === "CO_ADMIN" || input.adminLevel || input.adminTier) {
    await requireSuperiorAdmin(actor, "CREATE_ADMIN_OR_CO_ADMIN");
    await requireAdminAccessCode(actor, input, "CREATE_ADMIN");
  }
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw new HttpError(409, "A user with this email already exists");
  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        role,
        adminLevel: role === "ADMIN" ? (desiredLevel || "SUPER_ADMIN") : null,
        studentClass: input.studentClass || input.branch || null,
        branch: input.branch || input.studentClass || null,
        section: input.section || null,
        year: input.year || null,
        semester: input.semester || null,
        rollNo: input.rollNo || input.employeeId || input.facultyId || null,
        employeeId: input.employeeId || input.facultyId || input.rollNo || null,
        mustChangePassword: input.mustChangePassword ?? true,
        isActive: input.isActive ?? true,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        adminLevel: true,
        studentClass: true,
        branch: true,
        employeeId: true,
        section: true,
        year: true,
        semester: true,
        rollNo: true,
        mustChangePassword: true,
        isActive: true,
        createdAt: true,
      },
    });
    if (input.classIds && input.classIds.length && input.role !== "ADMIN") {
      await tx.classEnrollment.createMany({
        data: [...new Set(input.classIds)].map((classId) => ({
          userId: created.id,
          classId,
          roleInClass: input.role as "FACULTY" | "STUDENT",
        })),
      });
    }
    return created;
  }, { timeout: 30000 });

  await logAudit({ actor, action: "USER_CREATE", targetType: "User", targetId: user.id, details: { role: user.role } });
  return user;
}

export async function updateUser(id: string, input: UpdateUserInput, actor: AuthUser) {
  assertAdmin(actor);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new HttpError(404, "User not found");

  if (input.email && input.email !== target.email) {
    const conflict = await prisma.user.findUnique({ where: { email: input.email } });
    if (conflict) throw new HttpError(409, "Email is already in use");
  }
  if (id === actor.id && input.isActive === false) {
    throw new HttpError(400, "You cannot deactivate your own account");
  }
  if (id === actor.id && input.role && input.role !== "ADMIN") {
    throw new HttpError(400, "You cannot remove your own administrator role");
  }

  // Credential rule: blank/omitted password NEVER touches passwordHash or mustChangePassword.
  const newTempPassword = typeof input.password === "string" && input.password.trim().length > 0 ? input.password.trim() : null;
  const normalizedRole = input.role === "CO_ADMIN" ? "ADMIN" : input.role;
  const targetIsAdmin = isAnyAdmin(target);
  const desiredAdminRole =
    normalizedRole === "ADMIN" || input.role === "CO_ADMIN" || !!input.adminLevel || !!input.adminTier;
  const promotingToAdmin = desiredAdminRole && !targetIsAdmin;
  const demotingAdmin = targetIsAdmin && normalizedRole !== undefined && normalizedRole !== "ADMIN";
  const deactivatingAdmin = targetIsAdmin && input.isActive === false;
  const actorIsCoAdmin = isCoAdmin(actor);

  // Single-source-of-truth hierarchy enforcement (403 + AuditLog on violation).
  await assertCanModifyUser(actor, target, {
    destructive: deactivatingAdmin,
    newRole: normalizedRole,
    newAdminLevel: input.adminLevel || input.adminTier,
    action: "UPDATE_USER",
  });
  if (targetIsAdmin || desiredAdminRole) {
    await requireSuperiorAdmin(actor, "MODIFY_ADMIN_OR_CO_ADMIN");
  }
  // Primary Admin sets ALL temporary passwords using the server-side Admin Master Key.
  // Co-Admins never use this master key — they must supply a 6-digit code (below).
  if (isSuperiorAdmin(actor) && newTempPassword) {
    await requireAdminAccessCode(actor, input, "SET_TEMP_PASSWORD");
  }
  if (promotingToAdmin) {
    await requireAdminAccessCode(actor, input, "PROMOTE_ADMIN");
  }
  if (demotingAdmin || deactivatingAdmin) {
    await assertNotRemovingLastAdmin(target, actor);
  }

  // Verify & atomically consume the Co-Admin 6-digit code BEFORE opening the interactive
  // transaction (SQLite single-connection avoids nested client deadlocks).
  if (actorIsCoAdmin && newTempPassword) {
    await verifyAndConsumeCoAdminCode({
      code: input.accessCode,
      coAdminId: actor.id,
      targetUserId: id,
      targetRole: target.role,
    });
  }
  const passwordHash = newTempPassword ? await hashPassword(newTempPassword) : undefined;
  const nextRollNo =
    input.rollNo !== undefined ? input.rollNo || null
    : input.employeeId !== undefined ? input.employeeId || null
    : input.facultyId !== undefined ? input.facultyId || null
    : undefined;
  const nextBranch = input.branch !== undefined ? input.branch || null : input.studentClass;

  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id },
      data: {
        name: input.name,
        email: input.email,
        role: normalizedRole,
        adminLevel:
          normalizedRole !== undefined && normalizedRole !== "ADMIN"
            ? null
            : input.adminLevel || input.adminTier || (input.role === "CO_ADMIN" ? "CO_ADMIN" : promotingToAdmin ? "CO_ADMIN" : undefined),
        studentClass: nextBranch === undefined ? undefined : nextBranch || null,
        branch: nextBranch === undefined ? undefined : nextBranch || null,
        section: input.section === undefined ? undefined : input.section || null,
        year: input.year === undefined ? undefined : input.year || null,
        semester: input.semester === undefined ? undefined : input.semester || null,
        rollNo: nextRollNo === undefined ? undefined : nextRollNo || null,
        employeeId: nextRollNo === undefined ? undefined : nextRollNo || null,
        isActive: input.isActive,
        ...(passwordHash
          ? { passwordHash, mustChangePassword: true }
          : input.mustChangePassword !== undefined
            ? { mustChangePassword: input.mustChangePassword }
            : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        adminLevel: true,
        studentClass: true,
        employeeId: true,
        branch: true,
        section: true,
        year: true,
        semester: true,
        rollNo: true,
        mustChangePassword: true,
        isActive: true,
        createdAt: true,
      },
    });
    if (input.classIds !== undefined || input.role !== undefined) {
      await tx.classEnrollment.deleteMany({ where: { userId: id } });
      if (updated.role !== "ADMIN" && input.classIds?.length) {
        await tx.classEnrollment.createMany({
          data: [...new Set(input.classIds)].map((classId) => ({
            userId: id,
            classId,
            roleInClass: updated.role as "FACULTY" | "STUDENT",
          })),
        });
      }
    }
    return updated;
  }, { timeout: 30000 });

  await logAudit({
    actor,
    action: newTempPassword ? "PASSWORD_RESET" : input.isActive === false ? "USER_DEACTIVATE" : input.isActive === true ? "USER_REACTIVATE" : "USER_UPDATE",
    targetType: "User",
    targetId: id,
    details: { fields: Object.keys(input), passwordReset: !!newTempPassword },
  });
  return {
    ...user,
    passwordStatus: newTempPassword ? "temporary_password_set" : "unchanged",
    loginId: user.rollNo || user.employeeId || user.email,
  };
}

export interface DeleteUserOptions {
  accessCode?: string | null;
  mode?: "hard" | "soft";
}

/** Primary/Superior Admin only. Soft-deactivates by default; explicit hard delete cleans relations safely. */
export async function deleteUser(id: string, actor: AuthUser, options: DeleteUserOptions = {}) {
  await requireSuperiorAdmin(actor, "DELETE_USER");
  if (id === actor.id) throw new HttpError(400, "You cannot delete your own account");

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new HttpError(404, "User not found");

  // Last active superior Admin lock (check all active superior Admins, including legacy null adminLevel).
  if (isSuperiorAdmin(target)) {
    const activeAdmins = await prisma.user.findMany({
      where: { role: "ADMIN", isActive: true },
      select: { id: true, role: true, adminLevel: true },
    });
    if (activeAdmins.filter((a) => isSuperiorAdmin(a)).length <= 1) {
      await logAudit({
        actor,
        action: "ADMIN_REMOVAL_BLOCKED",
        targetType: "User",
        targetId: id,
        reason: "Cannot delete the last remaining active Primary Administrator",
        details: { email: target.email, role: target.role },
      });
      throw new HttpError(409, "Cannot delete the last remaining active Primary Administrator");
    }
  }

  // Master key required for deleting privileged accounts (ADMIN or CO_ADMIN).
  if (isAnyAdmin(target)) {
    await requireAdminAccessCode(
      actor,
      { adminAccessCode: options.accessCode },
      "DELETE_ADMIN_OR_CO_ADMIN"
    );
  }

  const mode = options.mode === "hard" ? "hard" : "soft";

  if (mode === "soft") {
    await prisma.user.update({ where: { id }, data: { isActive: false, mustChangePassword: false } });
  } else {
    // Hard delete: preserve shared history by reassigning FKs to the acting Primary Admin,
    // then let Prisma cascade clean enrollments, attempts, answers, overrides & bank items.
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.updateMany({ where: { actorId: id }, data: { actorId: actor.id } });
      await tx.exam.updateMany({ where: { createdById: id }, data: { createdById: actor.id } });
      await tx.passwordChangeAccessCode.updateMany({ where: { generatedById: id }, data: { generatedById: actor.id } });
      await tx.passwordChangeAccessCode.deleteMany({ where: { issuedToCoAdminId: id } });
      await tx.user.delete({ where: { id } });
    }, { timeout: 30000 });
  }

  await logAudit({
    actor,
    action: "USER_DELETED",
    targetType: "User",
    targetId: id,
    reason: `${mode} delete via Primary Admin`,
    details: {
      mode,
      targetEmail: target.email,
      targetRole: target.role,
      targetAdminLevel: target.adminLevel,
      rollNo: target.rollNo,
      employeeId: target.employeeId,
    },
  });

  return { id, deleted: true, mode, email: target.email, role: target.role, rollNo: target.rollNo };
}

export async function importUsers(input: ImportUsersInput, actor: AuthUser) {
  assertAdmin(actor);
  const [classes, existing] = await Promise.all([
    prisma.classGroup.findMany({ select: { id: true, code: true } }),
    prisma.user.findMany({ select: { email: true } }),
  ]);
  const classByCode = new Map(classes.map((c) => [c.code.toUpperCase(), c.id]));
  const seenEmails = new Set(existing.map((u) => u.email.toLowerCase()));
  const errors: Array<{ row: number; email: string; error: string }> = [];
  const valid: Array<{
    row: number;
    name: string;
    email: string;
    password: string;
    role: string;
    classId?: string;
    studentClass?: string;
    section?: string;
    year?: string;
    semester?: string;
    rollNo?: string;
  }> = [];

  if (isCoAdmin(actor) && input.rows.some((r) => isAnyAdmin({ role: r.role }))) {
    await logAudit({ actor, action: "CO_ADMIN_BLOCKED", targetType: "User", targetId: actor.id, reason: "Co-Admin attempted bulk import of Admin/Co-Admin accounts" });
    throw new HttpError(403, "Co-Admins cannot import Administrator or Co-Admin accounts");
  }
  input.rows.forEach((r, idx) => {
    const row = idx + 2; // CSV row number including header
    const problems: string[] = [];
    if (seenEmails.has(r.email)) problems.push("Email already exists");
    const classId = r.classCode ? classByCode.get(r.classCode.toUpperCase()) : undefined;
    if (r.classCode && !classId) problems.push(`Unknown class code "${r.classCode}"`);
    const password = r.password || "Welcome@123";
    if (password.length < 6) problems.push("Password too short");
    if (problems.length) {
      errors.push({ row, email: r.email, error: problems.join("; ") });
    } else {
      seenEmails.add(r.email);
      valid.push({
        row,
        name: r.name,
        email: r.email,
        password,
        role: r.role,
        classId,
        studentClass: r.studentClass,
        section: r.section,
        year: r.year,
        semester: r.semester,
        rollNo: r.rollNo,
      });
    }
  });

  if (input.preview) {
    return { imported: 0, failed: errors.length, errors, previewOnly: true };
  }

  let imported = 0;
  for (const item of valid) {
    const created = await prisma.user.create({
      data: {
        name: item.name,
        email: item.email,
        role: item.role,
        studentClass: item.studentClass || null,
        branch: item.studentClass || null,
        section: item.section || null,
        year: item.year || null,
        semester: item.semester || null,
        rollNo: item.rollNo || null,
        employeeId: item.rollNo || null,
        mustChangePassword: true,
        passwordHash: await hashPassword(item.password),
        ...(item.classId && item.role !== "ADMIN"
          ? { enrollments: { create: { classId: item.classId, roleInClass: item.role as "FACULTY" | "STUDENT" } } }
          : {}),
      },
    });
    imported++;
    await logAudit({ actor, action: "USER_IMPORT", targetType: "User", targetId: created.id, details: { row: item.row } });
  }

  return { imported, failed: errors.length, errors };
}
