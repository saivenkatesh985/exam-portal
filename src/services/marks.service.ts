import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { assertExamManageable, getInstructorClassIds } from "@/services/exams.service";
import { requireSuperiorAdmin } from "@/lib/admin-security";
import { selectHeadlineAttempt } from "@/lib/attempt-policy";
import type { MarkRow } from "@/lib/analytics";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import type { attemptScoreUpdateSchema } from "@/lib/validation";
import type { z } from "zod";

export interface MarksFilters {
  examId?: string;
  classId?: string;
  studentId?: string;
  /** Include every attempt (used for student's own results history). */
  allAttempts?: boolean;
  result?: "ALL" | "PASS" | "FAIL";
  search?: string;
  sortBy?: "rollNo" | "studentName" | "examTitle" | "marks" | "percentage" | "submittedAt";
  sortDir?: "asc" | "desc";
}

/** Applies post-aggregation search, pass/fail filter, and sorting to report rows. */
export function applyReportOptions<T extends {
  rollNo?: string | null;
  studentName: string;
  studentEmail: string;
  examTitle: string;
  score: number;
  percentage: number;
  isPassed: boolean;
  submittedAt: Date | null;
}>(rows: T[], filters: MarksFilters): T[] {
  let out = rows;
  if (filters.result === "PASS") out = out.filter((r) => r.isPassed);
  if (filters.result === "FAIL") out = out.filter((r) => !r.isPassed);
  const q = filters.search?.trim().toLowerCase();
  if (q) {
    out = out.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        (r.rollNo ?? "").toLowerCase().includes(q) ||
        r.studentEmail.toLowerCase().includes(q) ||
        r.examTitle.toLowerCase().includes(q)
    );
  }
  const key = filters.sortBy;
  if (key) {
    const dir = filters.sortDir === "desc" ? -1 : 1;
    out = [...out].sort((a, b) => {
      const av = key === "marks" ? a.score : key === "submittedAt" ? (a.submittedAt?.getTime() ?? 0) : (a[key] ?? "");
      const bv = key === "marks" ? b.score : key === "submittedAt" ? (b.submittedAt?.getTime() ?? 0) : (b[key] ?? "");
      let cmp: number;
      if (typeof av === "number" && typeof bv === "number") cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return cmp * dir;
    });
  }
  return out;
}

export async function buildMarkRows(filters: MarksFilters, actor: AuthUser): Promise<MarkRow[]> {
  const where: Prisma.AttemptWhereInput = {
    status: { not: "IN_PROGRESS" },
    submittedAt: { not: null },
  };

  if (actor.role === "STUDENT") {
    where.studentId = actor.id;
  } else if (actor.role === "FACULTY") {
    const classIds = await getInstructorClassIds(actor.id);
    where.OR = [
      { exam: { createdById: actor.id } },
      ...(classIds.length ? [{ exam: { classId: { in: classIds } } }] : []),
    ];
  }

  if (filters.examId) where.examId = filters.examId;
  if (filters.studentId) {
    if (actor.role === "STUDENT" && filters.studentId !== actor.id) return [];
    where.studentId = filters.studentId;
  }
  if (filters.classId) {
    where.student = { enrollments: { some: { classId: filters.classId, roleInClass: "STUDENT" } } };
  }

  const attempts = await prisma.attempt.findMany({
    where,
    orderBy: [{ attemptNumber: "asc" }, { submittedAt: "asc" }],
    include: {
      student: {
        select: {
          id: true,
          name: true,
          email: true,
          studentClass: true,
          section: true,
          year: true,
          semester: true,
          rollNo: true,
          enrollments: {
            where: { roleInClass: "STUDENT" },
            select: { classGroup: { select: { name: true } } },
          },
        },
      },
      exam: {
        select: {
          id: true, title: true, subject: true, totalMarks: true, classId: true,
          maxAttempts: true, attemptScorePolicy: true,
          enableViolationScoring: true, violationPenaltyPoints: true,
        },
      },
      scoreOverriddenBy: {
        select: { name: true },
      },
    },
  });

  const toRow = (a: (typeof attempts)[number], attemptCount: number): MarkRow => {
    const totalMarks = round2(a.exam.totalMarks);
    const score = round2(a.totalScore);
    const percentage = totalMarks > 0 ? round2((score / totalMarks) * 100) : 0;
    const timeTakenMinutes = a.submittedAt
      ? round2((a.submittedAt.getTime() - a.startedAt.getTime()) / 60000)
      : 0;
    return {
      attemptId: a.id,
      studentId: a.student.id,
      studentName: a.student.name,
      studentEmail: a.student.email,
      studentClass: a.student.studentClass,
      section: a.student.section,
      year: a.student.year,
      semester: a.student.semester,
      rollNo: a.student.rollNo,
      classId: a.exam.classId,
      className: a.student.enrollments.map((e) => e.classGroup.name).join(", ") || (a.exam.classId ? "" : "Unassigned"),
      examId: a.exam.id,
      examTitle: a.exam.title,
      subject: a.exam.subject,
      totalMarks,
      score,
      originalScore: a.originalScore ?? a.totalScore,
      violationDeduction: round2(a.violationDeduction),
      autoViolationMarks: round2(
        Math.min(
          totalMarks,
          Math.max(0, (a.tabSwitchCount + a.fullscreenExitCount + a.extensionOrAiAlertCount) * (a.exam.violationPenaltyPoints ?? 0))
        )
      ),
      facultyAdjustedScore: a.facultyAdjustedScore,
      enableViolationScoring: a.exam.enableViolationScoring,
      violationPenaltyPoints: a.exam.violationPenaltyPoints,
      violationCount: a.tabSwitchCount + a.fullscreenExitCount + a.extensionOrAiAlertCount,
      extensionOrAiAlertCount: a.extensionOrAiAlertCount,
      scoreOverrideReason: a.scoreOverrideReason,
      scoreOverriddenByName: a.scoreOverriddenBy?.name ?? null,
      scoreOverriddenAt: a.scoreOverriddenAt,
      violationLogJson: a.violationLogJson,
      percentage,
      isPassed: a.isPassed,
      status: a.status,
      submittedAt: a.submittedAt,
      startedAt: a.startedAt,
      timeTakenMinutes,
      tabSwitchCount: a.tabSwitchCount,
      fullscreenExitCount: a.fullscreenExitCount,
      autoSubmittedForViolation: a.autoSubmittedForViolation,
      violationReason: a.violationReason,
      attemptNumber: a.attemptNumber,
      attemptCount,
      maxAttempts: a.exam.maxAttempts,
      attemptScorePolicy: a.exam.attemptScorePolicy,
    };
  };

  // Strict Student DTO isolation: never expose deductions, telemetry, or override notes.
  const studentSafeRow = (row: MarkRow): MarkRow => ({
    ...row,
    violationDeduction: undefined,
    autoViolationMarks: undefined,
    enableViolationScoring: undefined,
    violationPenaltyPoints: undefined,
    violationCount: undefined,
    extensionOrAiAlertCount: undefined,
    violationReason: undefined,
    violationLogJson: undefined,
    tabSwitchCount: 0,
    fullscreenExitCount: 0,
    autoSubmittedForViolation: false,
    facultyAdjustedScore: undefined,
    scoreOverrideReason: undefined,
    scoreOverriddenByName: undefined,
    scoreOverriddenAt: undefined,
  });

  // Student results history shows every attempt; Faculty/Admin headline reports use attemptScorePolicy.
  if (actor.role === "STUDENT") {
    return attempts.map((a) => studentSafeRow(toRow(a, 1)));
  }
  if (filters.allAttempts) {
    return attempts.map((a) => toRow(a, 1));
  }

  const groups = new Map<string, (typeof attempts)>();
  for (const a of attempts) {
    const key = `${a.examId}::${a.studentId}`;
    const list = groups.get(key) ?? [];
    list.push(a);
    groups.set(key, list);
  }
  const rows: MarkRow[] = [];
  for (const list of groups.values()) {
    const headline = selectHeadlineAttempt(list, list[0].exam.attemptScorePolicy);
    if (headline) rows.push(toRow(headline, list.length));
  }
  const sorted = rows.sort((a, b) => (b.submittedAt?.getTime() ?? 0) - (a.submittedAt?.getTime() ?? 0));
  return applyReportOptions(sorted, filters);
}

export async function listSubmissions(filters: MarksFilters, actor: AuthUser) {
  return buildMarkRows(filters, actor);
}

/** Report-only score editing: never modifies originalScore, totalScore, or raw answers. */
export async function updateAttemptScore(
  attemptId: string,
  input: z.infer<typeof attemptScoreUpdateSchema>,
  actor: AuthUser
) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: { exam: true },
  });
  if (!attempt) throw new HttpError(404, "Attempt not found");
  if (attempt.status === "IN_PROGRESS") throw new HttpError(400, "Cannot edit the score of an in-progress attempt");
  if (actor.role === "ADMIN") await requireSuperiorAdmin(actor, "UPDATE_ATTEMPT_SCORE");
  await assertExamManageable(attempt.examId, actor);

  const facultyAdjustedScore = round2(input.facultyAdjustedScore);
  const violationDeduction = round2(input.violationDeduction);
  const reason = input.reason.trim();
  if (facultyAdjustedScore < 0 || facultyAdjustedScore > attempt.exam.totalMarks) {
    throw new HttpError(400, `Faculty adjusted score must be between 0 and ${attempt.exam.totalMarks}`);
  }
  if (violationDeduction < 0) throw new HttpError(400, "Violation deduction cannot be negative");
  if (!reason) throw new HttpError(400, "A reason is required");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.attempt.update({
      where: { id: attemptId },
      data: {
        facultyAdjustedScore,
        violationDeduction,
        scoreOverrideReason: reason,
        scoreOverriddenById: actor.id,
        scoreOverriddenAt: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "ATTEMPT_SCORE_UPDATED",
        targetType: "Attempt",
        targetId: attemptId,
        reason,
        details: {
          originalScore: attempt.originalScore ?? attempt.totalScore,
          previousFacultyAdjustedScore: attempt.facultyAdjustedScore,
          facultyAdjustedScore,
          previousViolationDeduction: attempt.violationDeduction,
          violationDeduction,
          at: new Date().toISOString(),
        },
      },
    });
    return updated;
  });
}
