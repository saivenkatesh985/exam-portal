import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { requireSuperiorAdmin } from "@/lib/admin-security";
import { logAudit } from "@/services/audit.service";
import { assertExamManageable, assertExamVisible, getInstructorClassIds } from "@/services/exams.service";
import { computeTotalScore, gradeQuestion, isManualReviewQuestion } from "@/lib/grading";
import { describeMarksSchema, normalizeOptionKeys, resolveFullMarksSchema } from "@/lib/marks-schema";
import { computeAttemptDeadline, allowedAttempts } from "@/lib/attempt-policy";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import type { z } from "zod";
import type { extraTimeSchema, grantAttemptSchema, manualGradeSchema, saveAnswerSchema, violationSchema } from "@/lib/validation";

type SaveAnswerInput = z.infer<typeof saveAnswerSchema>;
type ManualGradeInput = z.infer<typeof manualGradeSchema>;
type ExtraTimeInput = z.infer<typeof extraTimeSchema>;
type GrantAttemptInput = z.infer<typeof grantAttemptSchema>;
type ViolationInput = z.infer<typeof violationSchema>;

const GRACE_SECONDS = 15;

export function attemptDeadline(
  attempt: { startedAt: Date; extraMinutes?: number | null },
  exam: { durationMinutes: number; endTime: Date; timingMode?: string | null },
  accessGranted = false
): Date {
  return computeAttemptDeadline(attempt, exam, accessGranted);
}

async function hasLateAccessOverride(studentId: string, examId: string): Promise<boolean> {
  const ov = await prisma.studentExamOverride.findUnique({
    where: { examId_studentId: { examId, studentId } },
    select: { accessGranted: true },
  });
  return Boolean(ov?.accessGranted);
}

/** Only the exam's owning Faculty or an Admin may grant per-student overrides. */
export async function assertExamOwner(examId: string, actor: AuthUser) {
  const exam = await prisma.exam.findUnique({ where: { id: examId } });
  if (!exam) throw new HttpError(404, "Exam not found");
  if (actor.role === "ADMIN") return exam;
  if (actor.role === "FACULTY" && exam.createdById === actor.id) return exam;
  throw new HttpError(403, "Only the exam's owning faculty or an administrator can perform this action");
}

export async function assertAttemptAccess(attemptId: string, actor: AuthUser) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: { exam: true },
  });
  if (!attempt) throw new HttpError(404, "Attempt not found");
  if (actor.role === "STUDENT" && attempt.studentId !== actor.id) {
    throw new HttpError(403, "You can only access your own attempts");
  }
  if (actor.role === "FACULTY") {
    const classIds = await getInstructorClassIds(actor.id);
    const owns = attempt.exam.createdById === actor.id || (!!attempt.exam.classId && classIds.includes(attempt.exam.classId));
    if (!owns) throw new HttpError(403, "You can only access attempts for your own exams");
  }
  return attempt;
}

/** Auto-finalize any expired in-progress attempt (server-authoritative timer). */
export async function finalizeExpiredAttempts(): Promise<number> {
  const expired = await prisma.attempt.findMany({
    where: { status: "IN_PROGRESS" },
    include: { exam: true },
  });
  const now = Date.now();
  let count = 0;
  for (const attempt of expired) {
    const deadline = attemptDeadline(
      attempt,
      attempt.exam,
      await hasLateAccessOverride(attempt.studentId, attempt.examId)
    );
    if (now > deadline.getTime() + GRACE_SECONDS * 1000) {
      await submitAttemptInternal(attempt.id, true);
      count++;
    }
  }
  return count;
}

export async function startOrResumeAttempt(examId: string, actor: AuthUser, accessKey?: string | null) {
  if (actor.role !== "STUDENT") throw new HttpError(403, "Only students can take exams");
  await finalizeExpiredAttempts();
  const override = await prisma.studentExamOverride.findUnique({
    where: { examId_studentId: { examId, studentId: actor.id } },
  });
  const exam = override?.accessGranted
    ? await prisma.exam.findUnique({ where: { id: examId } })
    : await assertExamVisible(examId, actor);
  if (!exam) throw new HttpError(404, "Exam not found");
  const now = new Date();
  if (exam.isLocked) throw new HttpError(403, "This exam is locked by the administrator");
  if (!exam.isEnabled) throw new HttpError(403, "This exam is currently disabled by your faculty");
  if (!exam.isPublished && !override?.accessGranted) throw new HttpError(403, "This exam is not published");
  // Faculty-granted access permits starting even outside the scheduled window.
  if (!override?.accessGranted && now < exam.startTime) {
    throw new HttpError(403, "This exam has not started yet");
  }

  // Resume an in-progress attempt without consuming a new attempt.
  const active = await prisma.attempt.findFirst({
    where: { examId, studentId: actor.id, status: "IN_PROGRESS" },
    orderBy: { attemptNumber: "desc" },
  });
  if (active) {
    // An active attempt may legitimately extend past the exam window via granted extra time or late access.
    if (Date.now() > attemptDeadline(active, exam, Boolean(override?.accessGranted)).getTime() + GRACE_SECONDS * 1000) {
      await submitAttemptInternal(active.id, true);
      throw new HttpError(409, "Time expired — your attempt was submitted automatically");
    }
    return active;
  }

  if (exam.restrictToGrantedStudents && !override?.accessGranted) {
    throw new HttpError(403, "Access to this exam has not been granted by your faculty");
  }
  if (!override?.accessGranted && now > exam.endTime && (exam.timingMode || "BOTH").toUpperCase() !== "DURATION") {
    throw new HttpError(403, "This exam window has ended");
  }

  // Access code has no expiry; explicitly granted students bypass it.
  const requiredKey = exam.accessKey?.trim();
  if (requiredKey && !override?.accessGranted) {
    const provided = (accessKey ?? "").trim();
    if (!provided || provided.toUpperCase() !== requiredKey.toUpperCase()) {
      throw new HttpError(403, "Invalid access key. Please enter the access key provided by your faculty.");
    }
  }

  const completedCount = await prisma.attempt.count({
    where: { examId, studentId: actor.id, status: { not: "IN_PROGRESS" } },
  });
  const max = allowedAttempts(override?.attemptLimitOverride ?? exam.maxAttempts, override?.bonusAttempts ?? 0);
  if (max !== null && completedCount >= max) {
    throw new HttpError(403, "Maximum attempts reached");
  }

  return prisma.attempt.create({
    data: {
      examId,
      studentId: actor.id,
      attemptNumber: completedCount + 1,
      status: "IN_PROGRESS",
      startedAt: now,
    },
  });
}

export async function getAttemptForTaking(examId: string, actor: AuthUser, explicitAttemptId?: string) {
  if (actor.role !== "STUDENT") throw new HttpError(403, "Only students can take exams");
  await finalizeExpiredAttempts();
  const exam = await assertExamVisible(examId, actor);
  const attempt = explicitAttemptId
    ? await prisma.attempt.findFirst({ where: { id: explicitAttemptId, examId, studentId: actor.id } })
    : await prisma.attempt.findFirst({
        where: { examId, studentId: actor.id, status: "IN_PROGRESS" },
        orderBy: { attemptNumber: "desc" },
      });
  if (!attempt) throw new HttpError(404, "Start the exam before taking it");
  if (attempt.status !== "IN_PROGRESS") throw new HttpError(409, "This attempt has already been submitted");

  const [questions, answers, override] = await Promise.all([
    prisma.question.findMany({ where: { examId }, orderBy: { orderIndex: "asc" } }),
    prisma.answer.findMany({ where: { attemptId: attempt.id } }),
    prisma.studentExamOverride.findUnique({ where: { examId_studentId: { examId, studentId: actor.id } } }),
  ]);
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));
  const deadline = attemptDeadline(attempt, exam, await hasLateAccessOverride(attempt.studentId, attempt.examId));
  const max = allowedAttempts(override?.attemptLimitOverride ?? exam.maxAttempts, override?.bonusAttempts ?? 0);

  return {
    attempt: {
      id: attempt.id,
      attemptNumber: attempt.attemptNumber,
      maxAttempts: max,
      extraMinutes: attempt.extraMinutes,
      extraTimeNote: attempt.extraTimeNote,
      startedAt: attempt.startedAt,
      status: attempt.status,
      tabSwitchCount: attempt.tabSwitchCount,
      fullscreenExitCount: attempt.fullscreenExitCount,
      autoSubmittedForViolation: attempt.autoSubmittedForViolation,
      violationReason: attempt.violationReason,
    },
    exam: {
      id: exam.id,
      title: exam.title,
      autoSubmitOnViolation: exam.autoSubmitOnViolation,
      maxViolations: exam.maxViolations,
      subject: exam.subject,
      description: exam.description,
      instructions: exam.instructions,
      durationMinutes: exam.durationMinutes,
      totalMarks: exam.totalMarks,
      passMarks: exam.passMarks,
      negativeMarkingEnabled: exam.negativeMarkingEnabled,
      shuffleQuestions: exam.shuffleQuestions,
      shuffleOptions: exam.shuffleOptions,
      endTime: exam.endTime,
    },
    deadline: deadline.toISOString(),
    serverNow: new Date().toISOString(),
    questions: questions.map((q) => {
      const a = answerMap.get(q.id);
      return {
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        options: q.options,
        marks: q.marks,
        difficulty: q.difficulty,
        orderIndex: q.orderIndex,
        responseData: a?.responseData ?? null,
        markedForReview: a?.markedForReview ?? false,
      };
    }),
  };
}

export async function saveAnswer(attemptId: string, input: SaveAnswerInput, actor: AuthUser) {
  if (actor.role !== "STUDENT") throw new HttpError(403, "Only students can save answers");
  await finalizeExpiredAttempts();
  const attempt = await assertAttemptAccess(attemptId, actor);
  if (attempt.studentId !== actor.id) throw new HttpError(403, "Not your attempt");
  if (attempt.status !== "IN_PROGRESS") throw new HttpError(409, "This attempt is no longer active");

  const deadline = attemptDeadline(attempt, attempt.exam, await hasLateAccessOverride(attempt.studentId, attempt.examId));
  if (Date.now() > deadline.getTime() + GRACE_SECONDS * 1000) {
    await submitAttemptInternal(attemptId, true);
    throw new HttpError(409, "Time expired — your attempt was submitted automatically");
  }

  const question = await prisma.question.findFirst({ where: { id: input.questionId, examId: attempt.examId } });
  if (!question) throw new HttpError(400, "Question does not belong to this exam");

  const answer = await prisma.answer.upsert({
    where: { attemptId_questionId: { attemptId, questionId: input.questionId } },
    create: {
      attemptId,
      questionId: input.questionId,
      responseData: (input.responseData ?? null) as Prisma.InputJsonValue,
      markedForReview: input.markedForReview ?? false,
    },
    update: {
      responseData: (input.responseData ?? null) as Prisma.InputJsonValue,
      ...(input.markedForReview !== undefined ? { markedForReview: input.markedForReview } : {}),
    },
  });

  let autoSubmitted = false;
  if ((input.tabSwitchIncrement ?? 0) > 0 || (input.fullscreenExitIncrement ?? 0) > 0) {
    const violation = await applyViolationIncrements(attempt, input);
    autoSubmitted = violation.autoSubmitted;
    if (autoSubmitted) {
      return {
        saved: true,
        autoSubmitted: true,
        answerId: answer.id,
        tabSwitchCount: violation.tabSwitchCount,
        fullscreenExitCount: violation.fullscreenExitCount,
        totalViolations: violation.totalViolations,
        maxViolations: violation.maxViolations,
        violationReason: violation.violationReason,
        deadline: deadline.toISOString(),
        serverNow: new Date().toISOString(),
      };
    }
  }

  return {
    saved: true,
    autoSubmitted: false,
    answerId: answer.id,
    deadline: deadline.toISOString(),
    serverNow: new Date().toISOString(),
  };
}

function buildViolationReason(
  counts: { tabSwitchCount: number; fullscreenExitCount: number; extensionOrAiAlertCount: number },
  maxViolations: number
): string {
  return `Auto-submitted after reaching the violation limit (${maxViolations}): ${counts.tabSwitchCount} tab switch(es) + ${counts.fullscreenExitCount} fullscreen exit(s) + ${counts.extensionOrAiAlertCount} focus/copy/AI alert(s).`;
}

export interface ViolationEvent {
  type: string;
  reason: string;
  timestamp: string;
}

function parseViolationLog(json: string | null | undefined): ViolationEvent[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ViolationEvent =>
        Boolean(e) &&
        typeof e === "object" &&
        typeof (e as ViolationEvent).type === "string" &&
        typeof (e as ViolationEvent).reason === "string" &&
        typeof (e as ViolationEvent).timestamp === "string"
    );
  } catch {
    return [];
  }
}

/** Persists violation counters + event log, opt-in deduction, and enforces the auto-submit threshold. */
async function applyViolationIncrements(
  attempt: {
    id: string;
    tabSwitchCount: number;
    fullscreenExitCount: number;
    extensionOrAiAlertCount: number;
    violationLogJson: string | null;
    violationReason: string | null;
    exam: { autoSubmitOnViolation: boolean; maxViolations: number; enableViolationScoring: boolean; violationPenaltyPoints: number };
  },
  input: {
    tabSwitchIncrement?: number;
    fullscreenExitIncrement?: number;
    extensionOrAiAlertIncrement?: number;
    events?: ViolationEvent[];
  }
) {
  const counts = {
    tabSwitchCount: attempt.tabSwitchCount + Math.max(0, input.tabSwitchIncrement ?? 0),
    fullscreenExitCount: attempt.fullscreenExitCount + Math.max(0, input.fullscreenExitIncrement ?? 0),
    extensionOrAiAlertCount: attempt.extensionOrAiAlertCount + Math.max(0, input.extensionOrAiAlertIncrement ?? 0),
  };
  const log = [...parseViolationLog(attempt.violationLogJson), ...(input.events ?? [])].slice(-500);
  const totalViolations = counts.tabSwitchCount + counts.fullscreenExitCount + counts.extensionOrAiAlertCount;
  const maxViolations = attempt.exam.maxViolations ?? 3;
  const autoSubmitted = Boolean(attempt.exam.autoSubmitOnViolation) && totalViolations >= maxViolations;
  const violationReason = autoSubmitted
    ? buildViolationReason(counts, maxViolations)
    : input.events?.at(-1)?.reason ?? attempt.violationReason;
  const violationDeduction = attempt.exam.enableViolationScoring
    ? round2(totalViolations * (attempt.exam.violationPenaltyPoints ?? 0))
    : undefined;

  await prisma.attempt.update({
    where: { id: attempt.id },
    data: {
      ...counts,
      violationLogJson: JSON.stringify(log),
      violationReason,
      ...(violationDeduction !== undefined ? { violationDeduction } : {}),
    },
  });
  if (autoSubmitted) {
    await submitAttemptInternal(attempt.id, true, violationReason);
  }
  return { ...counts, totalViolations, maxViolations, autoSubmitted, violationReason, violationDeduction };
}

/** Dedicated endpoint for reporting tab switches / fullscreen exits in real time. */
export async function recordViolation(attemptId: string, input: ViolationInput, actor: AuthUser) {
  if (actor.role !== "STUDENT") throw new HttpError(403, "Only students can report violations");
  const attempt = await assertAttemptAccess(attemptId, actor);
  if (attempt.studentId !== actor.id) throw new HttpError(403, "Not your attempt");
  if (attempt.status !== "IN_PROGRESS") {
    return {
      autoSubmitted: false,
      status: attempt.status,
      tabSwitchCount: attempt.tabSwitchCount,
      fullscreenExitCount: attempt.fullscreenExitCount,
      extensionOrAiAlertCount: attempt.extensionOrAiAlertCount,
    };
  }
  const result = await applyViolationIncrements(attempt, input);
  return { ...result, status: result.autoSubmitted ? "SUBMITTED" : "IN_PROGRESS" };
}

async function submitAttemptInternal(attemptId: string, auto = false, violationReason: string | null = null) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.attempt.findUnique({ where: { id: attemptId }, include: { exam: true } });
    if (!attempt) throw new HttpError(404, "Attempt not found");
    if (attempt.status !== "IN_PROGRESS") return attempt;

    const [questions, answers] = await Promise.all([
      tx.question.findMany({ where: { examId: attempt.examId }, orderBy: { orderIndex: "asc" } }),
      tx.answer.findMany({ where: { attemptId } }),
    ]);
    const answerByQuestion = new Map(answers.map((a) => [a.questionId, a]));
    const graded: Array<{ marksAwarded: number; isCorrect: boolean | null }> = [];
    let pendingManual = false;

    for (const q of questions) {
      const existing = answerByQuestion.get(q.id);
      const result = gradeQuestion(
        {
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          correctAnswer: q.correctAnswer,
          correctOptions: q.correctAnswer,
          marksSchema: q.marksSchema,
          acceptedBlanks: q.acceptedBlanks,
          partialCredit: q.partialCredit,
          marks: q.marks,
          negativeMarks: q.negativeMarks,
        },
        existing?.responseData,
        attempt.exam.negativeMarkingEnabled,
        attempt.exam
      );
      if (result.needsManualReview) pendingManual = true;
      graded.push(result);

      if (existing) {
        await tx.answer.update({
          where: { id: existing.id },
          data: {
            marksAwarded: result.marksAwarded,
            isCorrect: result.isCorrect,
          },
        });
      } else {
        await tx.answer.create({
          data: {
            attemptId,
            questionId: q.id,
            responseData: Prisma.JsonNull,
            marksAwarded: result.marksAwarded,
            isCorrect: result.isCorrect,
          },
        });
      }
    }

    const totalScore = computeTotalScore(graded);
    const isPassed = totalScore >= attempt.exam.passMarks;
    const totalViolations =
      attempt.tabSwitchCount + attempt.fullscreenExitCount + attempt.extensionOrAiAlertCount;
    const deduction = attempt.exam.enableViolationScoring
      ? round2(totalViolations * (attempt.exam.violationPenaltyPoints ?? 0))
      : undefined;
    const updated = await tx.attempt.update({
      where: { id: attemptId },
      data: {
        status: pendingManual ? "SUBMITTED" : "GRADED",
        submittedAt: new Date(),
        totalScore,
        originalScore: totalScore,
        isPassed,
        ...(deduction !== undefined ? { violationDeduction: deduction } : {}),
        ...(violationReason
          ? { autoSubmittedForViolation: true, violationReason }
          : {}),
      },
    });

    if (attempt.exam.resultReleaseMode === "INSTANT" && !attempt.exam.resultsPublished) {
      await tx.exam.update({ where: { id: attempt.examId }, data: { resultsPublished: true } });
    }
    void auto;
    return updated;
  });
}

export async function submitAttempt(attemptId: string, actor: AuthUser) {
  if (actor.role !== "STUDENT") throw new HttpError(403, "Only students can submit attempts");
  const attempt = await assertAttemptAccess(attemptId, actor);
  if (attempt.studentId !== actor.id) throw new HttpError(403, "Not your attempt");
  if (attempt.status !== "IN_PROGRESS") throw new HttpError(409, "Attempt already submitted");

  const deadline = attemptDeadline(attempt, attempt.exam, await hasLateAccessOverride(attempt.studentId, attempt.examId));
  // Server-side expiry check even if client attempts a late submit (15s grace for network).
  if (Date.now() > deadline.getTime() + GRACE_SECONDS * 1000) {
    return submitAttemptInternal(attemptId, true);
  }
  return submitAttemptInternal(attemptId, false);
}

export async function getAttemptResult(attemptId: string, actor: AuthUser) {
  const attempt = await assertAttemptAccess(attemptId, actor);
  if (actor.role === "STUDENT" && !attempt.exam.resultsPublished) {
    throw new HttpError(403, "Results have not been published yet");
  }
  if (attempt.status === "IN_PROGRESS") throw new HttpError(409, "Attempt is still in progress");

  const [questions, answers, student] = await Promise.all([
    prisma.question.findMany({ where: { examId: attempt.examId }, orderBy: { orderIndex: "asc" } }),
    prisma.answer.findMany({ where: { attemptId } }),
    prisma.user.findUnique({
      where: { id: attempt.studentId },
      select: {
        id: true, name: true, email: true, rollNo: true, employeeId: true,
        studentClass: true, branch: true, section: true,
      },
    }),
  ]);
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));

  return {
    student: student ?? {
      id: attempt.studentId,
      name: "",
      email: "",
      rollNo: null,
      employeeId: null,
      studentClass: null,
      branch: null,
      section: null,
    },
    attempt: {
      id: attempt.id,
      attemptNumber: attempt.attemptNumber,
      extraMinutes: attempt.extraMinutes,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      totalScore: attempt.totalScore,
      originalScore: attempt.originalScore ?? attempt.totalScore,
      isPassed: attempt.isPassed,
      // Strict dual display: Students never receive violation deductions, logs, or override notes.
      ...(actor.role === "STUDENT"
        ? {}
        : {
            tabSwitchCount: attempt.tabSwitchCount,
            fullscreenExitCount: attempt.fullscreenExitCount,
            extensionOrAiAlertCount: attempt.extensionOrAiAlertCount,
            autoSubmittedForViolation: attempt.autoSubmittedForViolation,
            violationReason: attempt.violationReason,
            violationLogJson: attempt.violationLogJson,
            violationDeduction: attempt.violationDeduction,
            facultyAdjustedScore: attempt.facultyAdjustedScore,
            scoreOverrideReason: attempt.scoreOverrideReason,
            scoreOverriddenAt: attempt.scoreOverriddenAt,
          }),
    },
    exam: {
      id: attempt.exam.id,
      title: attempt.exam.title,
      subject: attempt.exam.subject,
      totalMarks: attempt.exam.totalMarks,
      passMarks: attempt.exam.passMarks,
      resultsPublished: attempt.exam.resultsPublished,
    },
    breakdown: questions.map((q) => {
      const a = answerMap.get(q.id);
      // Strict Student DTO: question + awarded mark only; no answers, keys, feedback, or explanations.
      if (actor.role === "STUDENT") {
        return {
          answerId: a?.id ?? "",
          questionId: q.id,
          orderIndex: q.orderIndex,
          type: q.type,
          prompt: q.prompt,
          marks: q.marks,
          marksAwarded: a?.marksAwarded ?? 0,
        };
      }
      return {
        answerId: a?.id ?? "",
        questionId: q.id,
        orderIndex: q.orderIndex,
        type: q.type,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        options: q.options,
        marks: q.marks,
        correctAnswer: q.correctAnswer,
        acceptedBlanks: q.acceptedBlanks,
        explanation: q.explanation,
        responseData: a?.responseData ?? null,
        marksAwarded: a?.marksAwarded ?? 0,
        isCorrect: a?.isCorrect ?? null,
        isManuallyGraded: a?.isManuallyGraded ?? false,
        teacherFeedback: a?.teacherFeedback ?? null,
      };
    }),
  };
}

/**
 * Full read-only response sheet for an exam's owning faculty or admin.
 * Strictly checks exam management ownership and returns every question paired
 * with the student's saved response, grading metadata, and review flag.
 */
export async function getExamAttemptDetail(examId: string, attemptId: string, actor: AuthUser) {
  const exam = await assertExamManageable(examId, actor);
  const attempt = await prisma.attempt.findFirst({
    where: { id: attemptId, examId },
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
        },
      },
      scoreOverriddenBy: { select: { name: true } },
    },
  });
  if (!attempt) throw new HttpError(404, "Attempt not found for this exam");

  const [questions, answers] = await Promise.all([
    prisma.question.findMany({ where: { examId }, orderBy: { orderIndex: "asc" } }),
    prisma.answer.findMany({ where: { attemptId } }),
  ]);
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));

  return {
    student: attempt.student,
    attempt: {
      id: attempt.id,
      attemptNumber: attempt.attemptNumber,
      extraMinutes: attempt.extraMinutes,
      extraTimeNote: attempt.extraTimeNote,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      totalScore: attempt.totalScore,
      originalScore: attempt.originalScore ?? attempt.totalScore,
      isPassed: attempt.isPassed,
      tabSwitchCount: attempt.tabSwitchCount,
      fullscreenExitCount: attempt.fullscreenExitCount,
      extensionOrAiAlertCount: attempt.extensionOrAiAlertCount,
      autoSubmittedForViolation: attempt.autoSubmittedForViolation,
      violationReason: attempt.violationReason,
      violationLogJson: attempt.violationLogJson,
      violationDeduction: attempt.violationDeduction,
      autoViolationMarks: round2(
        Math.min(
          exam.totalMarks,
          Math.max(0, (attempt.tabSwitchCount + attempt.fullscreenExitCount + attempt.extensionOrAiAlertCount) * (exam.violationPenaltyPoints ?? 0))
        )
      ),
      facultyAdjustedScore: attempt.facultyAdjustedScore,
      scoreOverrideReason: attempt.scoreOverrideReason,
      scoreOverriddenByName: attempt.scoreOverriddenBy?.name ?? null,
      scoreOverriddenById: attempt.scoreOverriddenById,
      scoreOverriddenAt: attempt.scoreOverriddenAt,
    },
    exam: {
      id: exam.id,
      title: exam.title,
      autoSubmitOnViolation: exam.autoSubmitOnViolation,
      maxViolations: exam.maxViolations,
      enableViolationScoring: exam.enableViolationScoring,
      violationPenaltyPoints: exam.violationPenaltyPoints,
      subject: exam.subject,
      totalMarks: exam.totalMarks,
      passMarks: exam.passMarks,
      durationMinutes: exam.durationMinutes,
      negativeMarkingEnabled: exam.negativeMarkingEnabled,
      resultsPublished: exam.resultsPublished,
      marksSchema: exam.marksSchema,
    },
    questions: questions.map((q) => {
      const a = answerMap.get(q.id);
      return {
        answerId: a?.id ?? null,
        questionId: q.id,
        orderIndex: q.orderIndex,
        type: q.type,
        prompt: q.prompt,
        imageUrl: q.imageUrl,
        options: q.options,
        correctAnswer: q.correctAnswer,
        correctOptions: q.correctAnswer,
        marksSchema: q.marksSchema,
        acceptedBlanks: q.acceptedBlanks,
        partialCredit: q.partialCredit,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        difficulty: q.difficulty,
        // MCQ_MULTIPLE report-only grading metadata (never included in Student DTO).
        schemaRule: q.type === "MCQ_MULTIPLE" ? describeMarksSchema(resolveFullMarksSchema(q, exam)) : null,
        selectedOptions: q.type === "MCQ_MULTIPLE" ? normalizeOptionKeys(a?.responseData, q.options) : null,
        expectedOptions: q.type === "MCQ_MULTIPLE" ? normalizeOptionKeys(q.correctAnswer, q.options) : null,
        explanation: q.explanation,
        responseData: a?.responseData ?? null,
        marksAwarded: a?.marksAwarded ?? 0,
        isCorrect: a?.isCorrect ?? null,
        isManuallyGraded: a?.isManuallyGraded ?? false,
        needsManualReview: isManualReviewQuestion(q),
        teacherFeedback: a?.teacherFeedback ?? null,
        markedForReview: a?.markedForReview ?? false,
      };
    }),
  };
}

export async function manualGrade(attemptId: string, input: ManualGradeInput, actor: AuthUser) {
  if (actor.role === "STUDENT") throw new HttpError(403, "Students cannot grade attempts");
  // Only Primary Admin may override marks; Co-Admin has read-only access to marks.
  if (actor.role === "ADMIN") await requireSuperiorAdmin(actor, "MARK_OVERRIDE");
  const attempt = await assertAttemptAccess(attemptId, actor);
  if (attempt.status === "IN_PROGRESS") throw new HttpError(400, "Cannot grade an in-progress attempt");

  const answers = await prisma.answer.findMany({
    where: { attemptId, id: { in: input.grades.map((g) => g.answerId) } },
    include: { question: true },
  });
  if (answers.length !== input.grades.length) {
    throw new HttpError(400, "One or more answers do not belong to this attempt");
  }
  const answerMap = new Map(answers.map((a) => [a.id, a]));

  for (const g of input.grades) {
    const answer = answerMap.get(g.answerId)!;
    if (g.marksAwarded > answer.question.marks) {
      throw new HttpError(400, `Marks cannot exceed the maximum of ${answer.question.marks} for this question`);
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    for (const g of input.grades) {
      const answer = answerMap.get(g.answerId)!;
      await tx.answer.update({
        where: { id: g.answerId },
        data: {
          marksAwarded: round2(g.marksAwarded),
          teacherFeedback: g.teacherFeedback ?? answer.teacherFeedback,
          isCorrect: g.isCorrect ?? round2(g.marksAwarded) > 0,
          isManuallyGraded: true,
        },
      });
    }
    const allAnswers = await tx.answer.findMany({ where: { attemptId }, include: { question: true } });
    const totalScore = computeTotalScore(allAnswers);
    const isPassed = totalScore >= attempt.exam.passMarks;
    const pendingManual = allAnswers.some(
      (a) => isManualReviewQuestion(a.question) && !a.isManuallyGraded
    );
    return tx.attempt.update({
      where: { id: attemptId },
      data: { totalScore, isPassed, status: pendingManual ? "SUBMITTED" : "GRADED" },
    });
  });

  const auditGrades = input.grades.map((g) => {
    const answer = answerMap.get(g.answerId)!;
    return {
      answerId: g.answerId,
      questionId: answer.questionId,
      oldMarksAwarded: round2(answer.marksAwarded),
      newMarksAwarded: round2(g.marksAwarded),
      oldFeedback: answer.teacherFeedback,
      newFeedback: g.teacherFeedback ?? answer.teacherFeedback,
    };
  });

  await logAudit({
    actor,
    action: actor.role === "ADMIN" ? "MARK_OVERRIDE" : "MANUAL_GRADE",
    targetType: "Attempt",
    targetId: attemptId,
    reason: input.reason?.trim() || null,
    details: {
      studentId: attempt.studentId,
      examId: attempt.examId,
      actor: { id: actor.id, name: actor.name, role: actor.role },
      timestamp: new Date().toISOString(),
      totalScoreBefore: round2(attempt.totalScore),
      totalScoreAfter: updated.totalScore,
      grades: auditGrades,
    },
  });

  return updated;
}

/** Lightweight deadline endpoint for live extra-time updates during an exam. */
export async function getActiveAttemptDeadline(examId: string, actor: AuthUser) {
  if (actor.role !== "STUDENT") throw new HttpError(403, "Only students can check their deadline");
  await finalizeExpiredAttempts();
  const exam = await assertExamVisible(examId, actor);
  const attempt = await prisma.attempt.findFirst({
    where: { examId, studentId: actor.id, status: "IN_PROGRESS" },
    orderBy: { attemptNumber: "desc" },
  });
  if (!attempt) throw new HttpError(404, "No active attempt");
  const deadline = attemptDeadline(attempt, exam, await hasLateAccessOverride(attempt.studentId, attempt.examId));
  return {
    attemptId: attempt.id,
    attemptNumber: attempt.attemptNumber,
    extraMinutes: attempt.extraMinutes,
    extraTimeNote: attempt.extraTimeNote,
    deadline: deadline.toISOString(),
    serverNow: new Date().toISOString(),
  };
}

/** Admin or owning Faculty adds extra minutes to an active attempt. */
export async function grantExtraTime(examId: string, studentId: string, input: ExtraTimeInput, actor: AuthUser) {
  const exam = await assertExamOwner(examId, actor);
  const student = await prisma.user.findUnique({ where: { id: studentId }, select: { id: true, name: true, email: true } });
  if (!student) throw new HttpError(404, "Student not found");

  const attempt = await prisma.attempt.findFirst({
    where: { examId, studentId, status: "IN_PROGRESS" },
    orderBy: { attemptNumber: "desc" },
  });
  if (!attempt) throw new HttpError(400, "Student has no active in-progress attempt for this exam");

  const updated = await prisma.attempt.update({
    where: { id: attempt.id },
    data: {
      extraMinutes: attempt.extraMinutes + input.minutes,
      extraTimeNote: input.note?.trim() || attempt.extraTimeNote,
    },
  });
  const deadline = attemptDeadline(updated, exam, await hasLateAccessOverride(updated.studentId, updated.examId));
  const note = input.note?.trim() || null;

  await logAudit({
    actor,
    action: "EXTRA_TIME_GRANTED",
    targetType: "Attempt",
    targetId: updated.id,
    reason: note,
    details: {
      examId,
      studentId,
      studentName: student.name,
      addedMinutes: input.minutes,
      totalExtraMinutes: updated.extraMinutes,
      newDeadline: deadline.toISOString(),
    },
  });

  return {
    attemptId: updated.id,
    attemptNumber: updated.attemptNumber,
    extraMinutes: updated.extraMinutes,
    extraTimeNote: updated.extraTimeNote,
    deadline: deadline.toISOString(),
  };
}

/** Admin or owning Faculty grants one additional attempt to a student. */
export async function grantBonusAttempt(examId: string, studentId: string, input: GrantAttemptInput, actor: AuthUser) {
  await assertExamOwner(examId, actor);
  const student = await prisma.user.findUnique({ where: { id: studentId }, select: { id: true, name: true, email: true } });
  if (!student) throw new HttpError(404, "Student not found");

  const override = await prisma.studentExamOverride.upsert({
    where: { examId_studentId: { examId, studentId } },
    create: {
      examId,
      studentId,
      bonusAttempts: 1,
      overrideReason: input.reason?.trim() || null,
      grantedById: actor.id,
    },
    update: {
      bonusAttempts: { increment: 1 },
      overrideReason: input.reason?.trim() || undefined,
      grantedById: actor.id,
    },
  });

  await logAudit({
    actor,
    action: "BONUS_ATTEMPT_GRANTED",
    targetType: "Exam",
    targetId: examId,
    reason: input.reason?.trim() || null,
    details: { studentId, studentName: student.name, bonusAttempts: override.bonusAttempts },
  });

  await prisma.attempt.deleteMany({ where: { examId, studentId, status: "IN_PROGRESS" } });

  return {
    examId,
    studentId,
    bonusAttempts: override.bonusAttempts,
    overrideReason: override.overrideReason,
  };
}
