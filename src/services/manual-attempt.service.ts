import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { manualAttemptSchema } from "@/lib/validation";

type ManualAttemptInput = z.infer<typeof manualAttemptSchema>;

/** Owning Faculty (or Admin) grants bonus/custom attempt access by Student Roll No & Exam Title. */
export async function grantManualAttempt(input: ManualAttemptInput, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot grant attempts");

  const exam = await prisma.exam.findUnique({ where: { id: input.examId } });
  if (!exam) throw new HttpError(404, "Exam not found");
  if (actor.role === "FACULTY" && exam.createdById !== actor.id) {
    throw new HttpError(403, "You can only grant attempts for your own exams");
  }

  const rollNo = input.rollNo.trim().toUpperCase();
  const student = await prisma.user.findFirst({
    where: {
      role: "STUDENT",
      OR: [{ rollNo }, { employeeId: rollNo }, { email: input.rollNo.trim().toLowerCase() }],
    },
    select: { id: true, name: true, email: true, rollNo: true, studentClass: true, branch: true, section: true },
  });
  if (!student) throw new HttpError(404, `No student found with Roll No "${rollNo}"`);

  const note = input.note?.trim() || null;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.studentExamOverride.findUnique({
      where: { examId_studentId: { examId: exam.id, studentId: student.id } },
    });
    const data = {
      accessGranted: input.action !== "revoke_access",
      bonusAttempts:
        input.action === "grant_bonus" ? (existing?.bonusAttempts ?? 0) + 1
        : input.action === "reset_access" ? 0
        : (existing?.bonusAttempts ?? 0),
      attemptLimitOverride:
        input.action === "set_limit" ? (input.attemptLimit ?? null)
        : input.action === "reset_access" ? null
        : (existing?.attemptLimitOverride ?? null),
      overrideReason: note,
      note,
      grantedById: actor.id,
    };
    const override = await tx.studentExamOverride.upsert({
      where: { examId_studentId: { examId: exam.id, studentId: student.id } },
      create: { examId: exam.id, studentId: student.id, ...data },
      update: data,
    });
    const attemptsUsed = await tx.attempt.count({
      where: { examId: exam.id, studentId: student.id, status: { not: "IN_PROGRESS" } },
    });
    const baseMax = override.attemptLimitOverride ?? exam.maxAttempts;
    const allowedAttempts = baseMax === null ? null : baseMax + override.bonusAttempts;
    return { override, attemptsUsed, allowedAttempts, attemptsRemaining: allowedAttempts === null ? null : Math.max(0, allowedAttempts - attemptsUsed) };
  });

  await logAudit({
    actor,
    action: "MANUAL_ATTEMPT_GRANT",
    targetType: "Exam",
    targetId: exam.id,
    reason: note,
    details: {
      action: input.action,
      studentId: student.id,
      studentName: student.name,
      rollNo: student.rollNo,
      attemptLimit: input.attemptLimit ?? null,
      ...result,
    },
  });

  return {
    exam: { id: exam.id, title: exam.title },
    student,
    ...result,
  };
}

/** Lookup student by roll no with current attempt usage for the selected exam. */
export async function lookupStudentAccess(examId: string, rollNo: string, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot look up access");
  const exam = await prisma.exam.findUnique({ where: { id: examId } });
  if (!exam) throw new HttpError(404, "Exam not found");
  if (actor.role === "FACULTY" && exam.createdById !== actor.id) {
    throw new HttpError(403, "You can only view access for your own exams");
  }
  const normalized = rollNo.trim().toUpperCase();
  const student = await prisma.user.findFirst({
    where: {
      role: "STUDENT",
      OR: [{ rollNo: normalized }, { employeeId: normalized }, { email: rollNo.trim().toLowerCase() }],
    },
    select: { id: true, name: true, email: true, rollNo: true, studentClass: true, branch: true, section: true },
  });
  if (!student) return null;
  const [attemptsUsed, override] = await Promise.all([
    prisma.attempt.count({ where: { examId, studentId: student.id, status: { not: "IN_PROGRESS" } } }),
    prisma.studentExamOverride.findUnique({ where: { examId_studentId: { examId, studentId: student.id } } }),
  ]);
  const baseMax = override?.attemptLimitOverride ?? exam.maxAttempts;
  const allowedAttempts = baseMax === null ? null : baseMax + (override?.bonusAttempts ?? 0);
  return { student, attemptsUsed, allowedAttempts, bonusAttempts: override?.bonusAttempts ?? 0, accessGranted: override?.accessGranted ?? false, note: override?.note };
}
