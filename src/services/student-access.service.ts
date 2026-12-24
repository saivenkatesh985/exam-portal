import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";
import { assertExamManageable } from "@/services/exams.service";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { studentAccessUpdateSchema } from "@/lib/validation";

type AccessUpdateInput = z.infer<typeof studentAccessUpdateSchema>;

export async function listStudentAccess(examId: string, actor: AuthUser) {
  const exam = await assertExamManageable(examId, actor);

  const studentWhere = {
    role: "STUDENT",
    isActive: true,
    ...(exam.classId ? { enrollments: { some: { classId: exam.classId, roleInClass: "STUDENT" } } } : {}),
  };
  const [students, overrides, attempts] = await Promise.all([
    prisma.user.findMany({
      where: studentWhere,
      select: {
        id: true, name: true, email: true, rollNo: true, employeeId: true,
        studentClass: true, branch: true, section: true,
      },
      orderBy: [{ rollNo: "asc" }, { name: "asc" }],
      take: 1000,
    }),
    prisma.studentExamOverride.findMany({ where: { examId } }),
    prisma.attempt.findMany({
      where: { examId },
      select: { studentId: true, status: true, totalScore: true, submittedAt: true, attemptNumber: true },
    }),
  ]);

  const overrideByStudent = new Map(overrides.map((o) => [o.studentId, o]));
  const attemptsByStudent = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const list = attemptsByStudent.get(a.studentId) ?? [];
    list.push(a);
    attemptsByStudent.set(a.studentId, list);
  }

  const rows = students.map((s) => {
    const ov = overrideByStudent.get(s.id);
    const studentAttempts = attemptsByStudent.get(s.id) ?? [];
    const attemptsUsed = studentAttempts.filter((a) => a.status !== "IN_PROGRESS").length;
    const baseMax = ov?.attemptLimitOverride ?? exam.maxAttempts;
    const allowedAttempts = baseMax === null ? null : baseMax + (ov?.bonusAttempts ?? 0);
    return {
      studentId: s.id,
      name: s.name,
      email: s.email,
      rollNo: s.rollNo || s.employeeId || "N/A",
      branch: s.branch || s.studentClass || null,
      section: s.section || null,
      inProgress: studentAttempts.some((a) => a.status === "IN_PROGRESS"),
      attemptsUsed,
      allowedAttempts,
      attemptsRemaining: allowedAttempts === null ? null : Math.max(0, allowedAttempts - attemptsUsed),
      accessGranted: ov?.accessGranted ?? false,
      bonusAttempts: ov?.bonusAttempts ?? 0,
      attemptLimitOverride: ov?.attemptLimitOverride ?? null,
      note: ov?.note ?? ov?.overrideReason ?? null,
    };
  });

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      maxAttempts: exam.maxAttempts,
      attemptScorePolicy: exam.attemptScorePolicy,
      restrictToGrantedStudents: exam.restrictToGrantedStudents,
    },
    students: rows,
  };
}

export async function updateStudentAccess(examId: string, input: AccessUpdateInput, actor: AuthUser) {
  const exam = await assertExamManageable(examId, actor);
  const students = await prisma.user.findMany({
    where: { id: { in: input.studentIds }, role: "STUDENT" },
    select: { id: true, name: true, rollNo: true },
  });
  if (students.length === 0) throw new HttpError(400, "No valid students found");

  const updated = await prisma.$transaction(async (tx) => {
    const results = [];
    for (const student of students) {
      const existing = await tx.studentExamOverride.findUnique({
        where: { examId_studentId: { examId, studentId: student.id } },
      });
      const data = {
        accessGranted:
          input.action === "grant_access" ? true
          : input.action === "revoke_access" ? false
          : (existing?.accessGranted ?? false),
        bonusAttempts:
          input.action === "grant_bonus" ? (existing?.bonusAttempts ?? 0) + 1
          : input.action === "reset_access" ? 0
          : (existing?.bonusAttempts ?? 0),
        attemptLimitOverride:
          input.action === "set_limit" ? (input.attemptLimit ?? null)
          : input.action === "reset_access" ? null
          : (existing?.attemptLimitOverride ?? null),
        note: input.note?.trim() || existing?.note || null,
        overrideReason: input.note?.trim() || existing?.overrideReason || null,
        grantedById: actor.id,
      };
      const ov = await tx.studentExamOverride.upsert({
        where: { examId_studentId: { examId, studentId: student.id } },
        create: { examId, studentId: student.id, ...data },
        update: data,
      });
      const attemptsUsed = await tx.attempt.count({
        where: { examId, studentId: student.id, status: { not: "IN_PROGRESS" } },
      });
      const baseMax = ov.attemptLimitOverride ?? exam.maxAttempts;
      const allowedAttempts = baseMax === null ? null : baseMax + ov.bonusAttempts;
      results.push({
        studentId: student.id,
        name: student.name,
        rollNo: student.rollNo,
        attemptsUsed,
        allowedAttempts,
        attemptsRemaining: allowedAttempts === null ? null : Math.max(0, allowedAttempts - attemptsUsed),
        accessGranted: ov.accessGranted,
        bonusAttempts: ov.bonusAttempts,
      });
    }
    return results;
  });

  await logAudit({
    actor,
    action: "STUDENT_ACCESS_UPDATE",
    targetType: "Exam",
    targetId: examId,
    reason: input.note ?? null,
    details: { action: input.action, attemptLimit: input.attemptLimit ?? null, studentIds: input.studentIds, updated },
  });

  return { examId, action: input.action, updated };
}
