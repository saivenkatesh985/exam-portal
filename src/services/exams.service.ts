import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { logAudit } from "@/services/audit.service";
import { sanitizeQuestionForStudent } from "@/lib/rbac";
import { isSuperiorAdmin, requireSuperiorAdmin } from "@/lib/admin-security";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { examSchema, questionSchema, reorderQuestionsSchema, updateExamSchema } from "@/lib/validation";

type CreateExamInput = z.infer<typeof examSchema>;
type UpdateExamInput = z.infer<typeof updateExamSchema>;
type QuestionInput = z.infer<typeof questionSchema>;
type ReorderInput = z.infer<typeof reorderQuestionsSchema>;

export async function getInstructorClassIds(userId: string): Promise<string[]> {
  const rows = await prisma.classEnrollment.findMany({
    where: { userId, roleInClass: "FACULTY" },
    select: { classId: true },
  });
  return rows.map((r) => r.classId);
}

export async function getStudentClassIds(userId: string): Promise<string[]> {
  const rows = await prisma.classEnrollment.findMany({
    where: { userId, roleInClass: "STUDENT" },
    select: { classId: true },
  });
  return rows.map((r) => r.classId);
}

export async function assertExamManageable(examId: string, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot manage exams");
  const exam = await prisma.exam.findUnique({ where: { id: examId } });
  if (!exam) throw new HttpError(404, "Exam not found");
  if (actor.role === "ADMIN") {
    await requireSuperiorAdmin(actor, "MANAGE_EXAM");
    return exam;
  }
  const classIds = await getInstructorClassIds(actor.id);
  const owns = exam.createdById === actor.id || (!!exam.classId && classIds.includes(exam.classId));
  if (!owns) throw new HttpError(403, "You can only manage your own exams");
  return exam;
}

export async function assertExamVisible(examId: string, actor: AuthUser) {
  const exam = await prisma.exam.findUnique({ where: { id: examId } });
  if (!exam) throw new HttpError(404, "Exam not found");
  if (actor.role !== "STUDENT") return exam;
  if (!exam.isEnabled) throw new HttpError(403, "This exam is currently disabled by your faculty");
  const override = await prisma.studentExamOverride.findUnique({
    where: { examId_studentId: { examId, studentId: actor.id } },
    select: { accessGranted: true },
  });
  if (override?.accessGranted) return exam;
  if (!exam.isPublished) throw new HttpError(403, "This exam is not published");
  if (exam.classId) {
    const classIds = await getStudentClassIds(actor.id);
    if (!classIds.includes(exam.classId)) throw new HttpError(403, "You are not enrolled in the class for this exam");
  }
  return exam;
}

export async function recalculateTotalMarks(examId: string) {
  const agg = await prisma.question.aggregate({ where: { examId }, _sum: { marks: true } });
  const totalMarks = round2(agg._sum.marks ?? 0);
  await prisma.exam.update({ where: { id: examId }, data: { totalMarks } });
  return totalMarks;
}

export async function listExams(actor: AuthUser) {
  if (actor.role === "ADMIN") {
    const exams = await prisma.exam.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        classGroup: { select: { id: true, name: true, code: true } },
        _count: { select: { questions: true, attempts: true } },
      },
    });
    return exams;
  }
  if (actor.role === "FACULTY") {
    const classIds = await getInstructorClassIds(actor.id);
    return prisma.exam.findMany({
      where: { OR: [{ createdById: actor.id }, ...(classIds.length ? [{ classId: { in: classIds } }] : [])] },
      orderBy: { createdAt: "desc" },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        classGroup: { select: { id: true, name: true, code: true } },
        _count: { select: { questions: true, attempts: true } },
      },
    });
  }
  const classIds = await getStudentClassIds(actor.id);
  const grantedOverrides = await prisma.studentExamOverride.findMany({
    where: { studentId: actor.id, accessGranted: true },
    select: { examId: true },
  });
  const grantedExamIds = grantedOverrides.map((o) => o.examId);
  const exams = await prisma.exam.findMany({
    where: {
      isPublished: true,
      OR: [
        { classId: null },
        ...(classIds.length ? [{ classId: { in: classIds } }] : []),
        ...(grantedExamIds.length ? [{ id: { in: grantedExamIds } }] : []),
      ],
    },
    orderBy: { startTime: "asc" },
    include: {
      createdBy: { select: { id: true, name: true } },
      classGroup: { select: { id: true, name: true, code: true } },
      attempts: {
        where: { studentId: actor.id },
        orderBy: { attemptNumber: "asc" },
        select: {
          id: true, attemptNumber: true, extraMinutes: true, status: true,
          totalScore: true, isPassed: true, startedAt: true, submittedAt: true,
        },
      },
    },
  });
  const overrides = await prisma.studentExamOverride.findMany({
    where: { studentId: actor.id, examId: { in: exams.map((e) => e.id) } },
    select: { examId: true, bonusAttempts: true, attemptLimitOverride: true, accessGranted: true },
  });
  const overrideByExam = new Map(overrides.map((o) => [o.examId, o]));
  const now = Date.now();
  return exams.map((exam) => {
    const { accessKey, ...safeExam } = exam;
    const ov = overrideByExam.get(exam.id);
    const bonusAttempts = ov?.bonusAttempts ?? 0;
    const baseMax = ov?.attemptLimitOverride ?? exam.maxAttempts;
    const maxAllowed = baseMax === null ? null : baseMax + bonusAttempts;
    const completed = exam.attempts.filter((a) => a.status !== "IN_PROGRESS").length;
    return {
      ...safeExam,
      bonusAttempts,
      maxAllowedAttempts: maxAllowed,
      attemptsRemaining: maxAllowed === null ? null : Math.max(0, maxAllowed - completed),
      attemptsUsed: completed,
      requiresAccessKey: Boolean(accessKey && accessKey.trim().length > 0),
      accessGranted: ov?.accessGranted ?? false,
      attempts: exam.resultsPublished ? exam.attempts : exam.attempts.map((a) => ({ ...a, totalScore: 0, isPassed: false })),
      phase: !exam.isEnabled
        ? "DISABLED"
        : now < exam.startTime.getTime() && !ov?.accessGranted
          ? "UPCOMING"
          : (exam.timingMode || "BOTH").toUpperCase() === "DURATION" || ov?.accessGranted || now <= exam.endTime.getTime()
            ? "LIVE"
            : "COMPLETED",
    };
  });
}

export async function getExamDetail(examId: string, actor: AuthUser, includeQuestions = true) {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      classGroup: { select: { id: true, name: true, code: true } },
      questions: includeQuestions ? { orderBy: { orderIndex: "asc" } } : false,
    },
  });
  if (!exam) throw new HttpError(404, "Exam not found");
  if (actor.role === "ADMIN") return exam;
  if (actor.role === "FACULTY") {
    const classIds = await getInstructorClassIds(actor.id);
    if (exam.createdById !== actor.id && (!exam.classId || !classIds.includes(exam.classId))) {
      throw new HttpError(403, "You can only access your own exams");
    }
    return exam;
  }
  await assertExamVisible(examId, actor);
  const questions = "questions" in exam && Array.isArray(exam.questions) ? exam.questions : [];
  const attempts = await prisma.attempt.findMany({
    where: { examId, studentId: actor.id },
    orderBy: { attemptNumber: "asc" },
    select: { id: true, attemptNumber: true, status: true, submittedAt: true, totalScore: true, isPassed: true },
  });
  // Answer leakage prevention: only expose keys/explanations once submitted AND results published.
  const reveal = attempts.some((a) => a.status !== "IN_PROGRESS") && exam.resultsPublished;
  const { accessKey, ...safeExam } = exam;
  return {
    ...safeExam,
    requiresAccessKey: Boolean(accessKey && accessKey.trim().length > 0),
    attempts: exam.resultsPublished ? attempts : attempts.map((a) => ({ ...a, totalScore: 0, isPassed: false })),
    questions: reveal ? questions : questions.map((q) => sanitizeQuestionForStudent(q as unknown as Record<string, unknown>)),
    isLocked: false,
  };
}

export async function createExam(input: CreateExamInput, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot create exams");
  // Only the Primary Admin may create exams from an Admin account; Co-Admins are excluded.
  if (actor.role === "ADMIN") await requireSuperiorAdmin(actor, "CREATE_EXAM");
  if (input.classId && actor.role === "FACULTY") {
    const classIds = await getInstructorClassIds(actor.id);
    if (!classIds.includes(input.classId)) throw new HttpError(403, "You are not an instructor of this class");
  }
  const exam = await prisma.exam.create({
    data: {
      title: input.title,
      subject: input.subject,
      description: input.description ?? null,
      instructions: input.instructions ?? null,
      classId: input.classId || null,
      createdById: actor.id,
      durationMinutes: input.durationMinutes,
      totalMarks: round2(input.totalMarks ?? 0),
      passMarks: input.passMarks,
      negativeMarkingEnabled: input.negativeMarkingEnabled,
      shuffleQuestions: input.shuffleQuestions,
      shuffleOptions: input.shuffleOptions,
      timingMode: input.timingMode,
      maxAttempts: input.maxAttempts,
      attemptScorePolicy: input.attemptScorePolicy,
      restrictToGrantedStudents: input.restrictToGrantedStudents,
      startTime: input.startTime,
      endTime: input.endTime,
      isPublished: input.isPublished,
      resultsPublished: input.resultsPublished,
      resultReleaseMode: input.resultReleaseMode,
      accessKey: input.accessKey ? input.accessKey.trim().toUpperCase() : null,
      accessKeyIssuedAt: input.accessKey ? new Date() : null,
      autoSubmitOnViolation: input.autoSubmitOnViolation,
      maxViolations: input.maxViolations,
      enableViolationScoring: input.enableViolationScoring,
      violationPenaltyPoints: input.violationPenaltyPoints,
      isLocked: isSuperiorAdmin(actor) ? input.isLocked : false,
    },
  });
  await logAudit({ actor, action: "EXAM_CREATE", targetType: "Exam", targetId: exam.id, details: { title: exam.title } });
  return exam;
}

export async function updateExam(id: string, input: UpdateExamInput, actor: AuthUser) {
  const existing = await assertExamManageable(id, actor);
  if (input.classId && actor.role === "FACULTY") {
    const classIds = await getInstructorClassIds(actor.id);
    if (!classIds.includes(input.classId)) throw new HttpError(403, "You are not an instructor of this class");
  }
  // Faculty cannot use admin-only lock override.
  const data: Prisma.ExamUpdateInput = {
    title: input.title,
    subject: input.subject,
    description: input.description,
    instructions: input.instructions,
    durationMinutes: input.durationMinutes,
    passMarks: input.passMarks,
    negativeMarkingEnabled: input.negativeMarkingEnabled,
    shuffleQuestions: input.shuffleQuestions,
    shuffleOptions: input.shuffleOptions,
    timingMode: input.timingMode,
    maxAttempts: input.maxAttempts,
    attemptScorePolicy: input.attemptScorePolicy,
    startTime: input.startTime,
    endTime: input.endTime,
    isPublished: input.isPublished,
    resultsPublished: input.resultsPublished,
    resultReleaseMode: input.resultReleaseMode,
    ...(input.accessKey !== undefined
      ? {
          accessKey: input.accessKey ? input.accessKey.trim().toUpperCase() : null,
          accessKeyIssuedAt: input.accessKey ? new Date() : null,
        }
      : {}),
    ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
    autoSubmitOnViolation: input.autoSubmitOnViolation,
    maxViolations: input.maxViolations,
    enableViolationScoring: input.enableViolationScoring,
    violationPenaltyPoints: input.violationPenaltyPoints,
  };
  if (input.classId !== undefined) {
    data.classGroup = input.classId ? { connect: { id: input.classId } } : { disconnect: true };
  }
  if (isSuperiorAdmin(actor) && input.isLocked !== undefined) data.isLocked = input.isLocked;

  const exam = await prisma.exam.update({ where: { id }, data });
  if (input.isLocked !== undefined && input.isLocked !== existing.isLocked && isSuperiorAdmin(actor)) {
    await logAudit({ actor, action: input.isLocked ? "EXAM_LOCK" : "EXAM_UNLOCK", targetType: "Exam", targetId: id });
  }
  if (input.isEnabled !== undefined && input.isEnabled !== existing.isEnabled) {
    await logAudit({ actor, action: input.isEnabled ? "EXAM_ENABLED" : "EXAM_DISABLED", targetType: "Exam", targetId: id });
  }
  if (input.resultsPublished !== undefined && input.resultsPublished !== existing.resultsPublished) {
    await logAudit({ actor, action: input.resultsPublished ? "RESULT_PUBLISH" : "RESULT_UNPUBLISH", targetType: "Exam", targetId: id });
  }
  return exam;
}

export async function deleteExam(id: string, actor: AuthUser) {
  if (actor.role === "ADMIN") await requireSuperiorAdmin(actor, "DELETE_EXAM");
  const existing = await assertExamManageable(id, actor);
  if (actor.role === "FACULTY" && existing.createdById !== actor.id) {
    throw new HttpError(403, "You can only delete exams you created");
  }
  await prisma.exam.delete({ where: { id } });
  await logAudit({ actor, action: "EXAM_DELETE", targetType: "Exam", targetId: id });
  return { id, deleted: true };
}

export async function duplicateExam(id: string, actor: AuthUser) {
  const source = await assertExamManageable(id, actor);
  const questions = await prisma.question.findMany({ where: { examId: id }, orderBy: { orderIndex: "asc" } });
  const start = new Date();
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  const copy = await prisma.$transaction(async (tx) => {
    const created = await tx.exam.create({
      data: {
        title: `${source.title} (Copy)`,
        subject: source.subject,
        description: source.description,
        instructions: source.instructions,
        createdById: actor.id,
        classId: source.classId,
        durationMinutes: source.durationMinutes,
        totalMarks: source.totalMarks,
        passMarks: source.passMarks,
        negativeMarkingEnabled: source.negativeMarkingEnabled,
        shuffleQuestions: source.shuffleQuestions,
        shuffleOptions: source.shuffleOptions,
        timingMode: source.timingMode,
        maxAttempts: source.maxAttempts,
        attemptScorePolicy: source.attemptScorePolicy,
        restrictToGrantedStudents: false,
        startTime: start,
        endTime: end,
        isPublished: false,
        resultsPublished: false,
        resultReleaseMode: source.resultReleaseMode,
        accessKey: source.accessKey,
        autoSubmitOnViolation: source.autoSubmitOnViolation,
        maxViolations: source.maxViolations,
        isLocked: false,
      },
    });
    if (questions.length) {
      await tx.question.createMany({
        data: questions.map((q) => ({
          examId: created.id,
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          options: (q.options ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          correctAnswer: (q.correctAnswer ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          acceptedBlanks: (q.acceptedBlanks ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          partialCredit: q.partialCredit,
          marks: q.marks,
          negativeMarks: q.negativeMarks,
          difficulty: q.difficulty,
          explanation: q.explanation,
          orderIndex: q.orderIndex,
        })),
      });
    }
    return created;
  });
  await logAudit({ actor, action: "EXAM_DUPLICATE", targetType: "Exam", targetId: copy.id, details: { sourceExamId: id } });
  return copy;
}

export async function createQuestion(examId: string, input: QuestionInput, actor: AuthUser) {
  const exam = await assertExamManageable(examId, actor);
  const count = await prisma.question.count({ where: { examId } });
  const question = await prisma.$transaction(async (tx) => {
    const created = await tx.question.create({
      data: {
        examId,
        type: input.type,
        prompt: input.prompt,
        imageUrl: input.imageUrl || null,
        options: (input.options ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        correctAnswer: (input.correctAnswer ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        acceptedBlanks: (input.acceptedBlanks ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        partialCredit: input.partialCredit,
        marks: input.marks,
        negativeMarks: input.negativeMarks,
        difficulty: input.difficulty,
        explanation: input.explanation ?? null,
        orderIndex: input.orderIndex ?? count,
      },
    });
    const agg = await tx.question.aggregate({ where: { examId }, _sum: { marks: true } });
    await tx.exam.update({ where: { id: examId }, data: { totalMarks: round2(agg._sum.marks ?? 0) } });
    if (input.saveToBank) {
      const typeLabels: Record<string, string> = {
        MCQ_SINGLE: "Single Choice", MCQ_MULTI: "Multiple Choice", FILL_BLANK: "Fill in the Blank",
        TRUE_FALSE: "True / False", SHORT_ANSWER: "Short Answer", DESCRIPTIVE: "Descriptive", MATCHING: "Matching",
      };
      await tx.questionBankItem.create({
        data: {
          ownerId: actor.id,
          subject: input.bankSubject?.trim() || exam.subject,
          topic: input.bankTopic?.trim() || typeLabels[input.type] || "General",
          difficulty: input.difficulty,
          type: input.type,
          prompt: input.prompt,
          imageUrl: input.imageUrl || null,
          options: (input.options ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          correctAnswer: (input.correctAnswer ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          acceptedBlanks: (input.acceptedBlanks ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          partialCredit: input.partialCredit,
          marks: input.marks,
          negativeMarks: input.negativeMarks,
          explanation: input.explanation ?? null,
        },
      });
    }
    return created;
  });
  return question;
}

async function assertQuestionManageable(questionId: string, actor: AuthUser) {
  const question = await prisma.question.findUnique({ where: { id: questionId } });
  if (!question) throw new HttpError(404, "Question not found");
  await assertExamManageable(question.examId, actor);
  return question;
}

export async function updateQuestion(questionId: string, input: Partial<QuestionInput>, actor: AuthUser) {
  const existing = await assertQuestionManageable(questionId, actor);
  return prisma.$transaction(async (tx) => {
    const updated = await tx.question.update({
      where: { id: questionId },
      data: {
        type: input.type,
        prompt: input.prompt,
        imageUrl: input.imageUrl === "" ? null : input.imageUrl,
        options: input.options === undefined ? undefined : (input.options ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        correctAnswer: input.correctAnswer === undefined ? undefined : (input.correctAnswer ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        acceptedBlanks: input.acceptedBlanks === undefined ? undefined : (input.acceptedBlanks ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        partialCredit: input.partialCredit,
        marks: input.marks,
        negativeMarks: input.negativeMarks,
        difficulty: input.difficulty,
        explanation: input.explanation,
        orderIndex: input.orderIndex,
      },
    });
    const agg = await tx.question.aggregate({ where: { examId: existing.examId }, _sum: { marks: true } });
    await tx.exam.update({ where: { id: existing.examId }, data: { totalMarks: round2(agg._sum.marks ?? 0) } });
    return updated;
  });
}

export async function deleteQuestion(questionId: string, actor: AuthUser) {
  const existing = await assertQuestionManageable(questionId, actor);
  await prisma.$transaction(async (tx) => {
    await tx.question.delete({ where: { id: questionId } });
    await tx.answer.deleteMany({ where: { questionId } });
    const agg = await tx.question.aggregate({ where: { examId: existing.examId }, _sum: { marks: true } });
    await tx.exam.update({ where: { id: existing.examId }, data: { totalMarks: round2(agg._sum.marks ?? 0) } });
  });
  return { id: questionId, deleted: true };
}

export async function reorderQuestions(examId: string, input: ReorderInput, actor: AuthUser) {
  await assertExamManageable(examId, actor);
  const existing = await prisma.question.findMany({ where: { examId }, select: { id: true } });
  const validIds = new Set(existing.map((q) => q.id));
  if (input.orderedIds.length !== existing.length || input.orderedIds.some((id) => !validIds.has(id))) {
    throw new HttpError(400, "orderedIds must contain every question in this exam exactly once");
  }
  await prisma.$transaction(
    input.orderedIds.map((id, orderIndex) => prisma.question.update({ where: { id }, data: { orderIndex } }))
  );
  return { examId, order: input.orderedIds };
}
