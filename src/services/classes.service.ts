import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { createClassSchema, enrollSchema, updateClassSchema } from "@/lib/validation";

type CreateClassInput = z.infer<typeof createClassSchema>;
type UpdateClassInput = z.infer<typeof updateClassSchema>;
type EnrollInput = z.infer<typeof enrollSchema>;

function assertAdmin(actor: AuthUser) {
  if (actor.role !== "ADMIN") throw new HttpError(403, "Administrator access required");
}

export async function listClasses(actor?: AuthUser) {
  const where: Prisma.ClassGroupWhereInput = {};
  if (actor && actor.role === "FACULTY") {
    where.enrollments = { some: { userId: actor.id, roleInClass: "FACULTY" } };
  } else if (actor && actor.role === "STUDENT") {
    where.enrollments = { some: { userId: actor.id, roleInClass: "STUDENT" } };
  }
  return prisma.classGroup.findMany({
    where,
    orderBy: { name: "asc" },
    include: {
      enrollments: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              studentClass: true,
              section: true,
              year: true,
              semester: true,
              rollNo: true,
              isActive: true,
            },
          },
        },
      },
      _count: { select: { exams: true } },
    },
  });
}

export async function createClass(input: CreateClassInput, actor: AuthUser) {
  assertAdmin(actor);
  const conflict = await prisma.classGroup.findUnique({ where: { code: input.code } });
  if (conflict) throw new HttpError(409, "Class code already exists");

  const created = await prisma.$transaction(async (tx) => {
    const cls = await tx.classGroup.create({
      data: { name: input.name, code: input.code, description: input.description ?? null },
    });
    const userIds = [...(input.facultyIds ?? []), ...(input.studentIds ?? [])];
    if (userIds.length) {
      const users = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, role: true } });
      await tx.classEnrollment.createMany({
        data: users
          .filter((u) => u.role === "FACULTY" || u.role === "STUDENT")
          .map((u) => ({ classId: cls.id, userId: u.id, roleInClass: u.role as "FACULTY" | "STUDENT" })),
      });
    }
    return cls;
  });

  await logAudit({ actor, action: "CLASS_CREATE", targetType: "ClassGroup", targetId: created.id });
  return created;
}

export async function updateClass(id: string, input: UpdateClassInput, actor: AuthUser) {
  assertAdmin(actor);
  const existing = await prisma.classGroup.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, "Class not found");
  if (input.code && input.code !== existing.code) {
    const conflict = await prisma.classGroup.findUnique({ where: { code: input.code } });
    if (conflict) throw new HttpError(409, "Class code already exists");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const cls = await tx.classGroup.update({
      where: { id },
      data: { name: input.name, code: input.code, description: input.description },
    });
    if (input.facultyIds !== undefined) {
      await tx.classEnrollment.deleteMany({ where: { classId: id, roleInClass: "FACULTY" } });
      if (input.facultyIds.length) {
        const users = await tx.user.findMany({ where: { id: { in: input.facultyIds }, role: "FACULTY" }, select: { id: true } });
        await tx.classEnrollment.createMany({
          data: users.map((u) => ({ classId: id, userId: u.id, roleInClass: "FACULTY" })),
        });
      }
    }
    return cls;
  });

  await logAudit({ actor, action: "CLASS_UPDATE", targetType: "ClassGroup", targetId: id });
  return updated;
}

export async function deleteClass(id: string, actor: AuthUser) {
  assertAdmin(actor);
  const existing = await prisma.classGroup.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, "Class not found");
  await prisma.classGroup.delete({ where: { id } });
  await logAudit({ actor, action: "CLASS_DELETE", targetType: "ClassGroup", targetId: id, details: { code: existing.code } });
  return { id, deleted: true };
}

export async function enrollUsers(classId: string, input: EnrollInput, actor: AuthUser, remove = false) {
  assertAdmin(actor);
  const cls = await prisma.classGroup.findUnique({ where: { id: classId } });
  if (!cls) throw new HttpError(404, "Class not found");

  if (remove) {
    await prisma.classEnrollment.deleteMany({
      where: { classId, userId: { in: input.userIds }, roleInClass: input.roleInClass },
    });
  } else {
    const users = await prisma.user.findMany({
      where: { id: { in: input.userIds }, role: input.roleInClass },
      select: { id: true },
    });
    const existing = await prisma.classEnrollment.findMany({
      where: { classId, userId: { in: users.map((u) => u.id) } },
      select: { userId: true },
    });
    const existingIds = new Set(existing.map((e) => e.userId));
    await prisma.classEnrollment.createMany({
      data: users.filter((u) => !existingIds.has(u.id)).map((u) => ({ classId, userId: u.id, roleInClass: input.roleInClass })),
    });
  }
  await logAudit({
    actor,
    action: "BULK_ENROLLMENT",
    targetType: "ClassGroup",
    targetId: classId,
    details: { remove, roleInClass: input.roleInClass, userIds: input.userIds },
  });
  return { classId, count: input.userIds.length, removed: remove };
}
