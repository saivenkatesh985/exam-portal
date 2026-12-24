import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { buildMarkRows } from "@/services/marks.service";
import { assertExamManageable } from "@/services/exams.service";
import {
  classComparison,
  gradeDistribution,
  participationTrends,
  passRate,
  questionAccuracy,
  scoreHistogram,
  subjectAverages,
  summaryStats,
} from "@/lib/analytics";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";

export async function getAdminAnalytics(actor: AuthUser) {
  if (actor.role !== "ADMIN") throw new HttpError(403, "Administrator access required");

  const [students, faculty, exams, liveExams, pendingReviews, rows] = await Promise.all([
    prisma.user.count({ where: { role: "STUDENT" } }),
    prisma.user.count({ where: { role: "FACULTY" } }),
    prisma.exam.count(),
    prisma.exam.count({
      where: { isPublished: true, isLocked: false, startTime: { lte: new Date() }, endTime: { gte: new Date() } },
    }),
    prisma.attempt.count({ where: { status: "SUBMITTED" } }),
    buildMarkRows({}, actor),
  ]);

  return {
    kpis: {
      totalStudents: students,
      totalFaculty: faculty,
      totalExams: exams,
      liveExamsNow: liveExams,
      overallPassRate: passRate(rows),
      pendingManualReviews: pendingReviews,
    },
    subjectAverages: subjectAverages(rows),
    passFail: [
      { name: "Pass", value: rows.filter((r) => r.isPassed).length },
      { name: "Fail", value: rows.filter((r) => !r.isPassed).length },
    ],
    gradeDistribution: gradeDistribution(rows),
    participationTrends: participationTrends(rows),
    classComparison: classComparison(rows),
    recentMarks: rows.slice(0, 10),
  };
}

export async function getExamAnalytics(examId: string, actor: AuthUser) {
  const exam = await assertExamManageable(examId, actor);
  const [rows, questions, answers] = await Promise.all([
    buildMarkRows({ examId }, actor),
    prisma.question.findMany({ where: { examId }, orderBy: { orderIndex: "asc" } }),
    prisma.answer.findMany({
      where: { attempt: { examId, status: { not: "IN_PROGRESS" } } },
      select: { questionId: true, isCorrect: true, marksAwarded: true, responseData: true },
    }),
  ]);

  const byQuestion = new Map<string, typeof answers>();
  for (const a of answers) {
    const arr = byQuestion.get(a.questionId) ?? [];
    arr.push(a);
    byQuestion.set(a.questionId, arr);
  }

  const questionStats = questionAccuracy(
    questions.map((q, index) => {
      const qa = byQuestion.get(q.id) ?? [];
      return {
        questionId: q.id,
        orderIndex: index + 1,
        prompt: q.prompt,
        type: q.type,
        marks: q.marks,
        attemptedCount: qa.filter((a) => a.responseData !== null && a.responseData !== undefined && a.responseData !== "").length,
        correctCount: qa.filter((a) => a.isCorrect === true).length,
        totalAwarded: round2(qa.reduce((s, a) => s + a.marksAwarded, 0)),
        responseCount: qa.length,
      };
    })
  );

  return {
    exam: {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      totalMarks: exam.totalMarks,
      passMarks: exam.passMarks,
      resultsPublished: exam.resultsPublished,
      isPublished: exam.isPublished,
      isLocked: exam.isLocked,
    },
    summary: {
      ...summaryStats(rows),
      passRate: passRate(rows),
      passed: rows.filter((r) => r.isPassed).length,
      failed: rows.filter((r) => !r.isPassed).length,
    },
    histogram: scoreHistogram(rows),
    gradeDistribution: gradeDistribution(rows),
    questionAccuracy: questionStats,
    hardestQuestions: [...questionStats].sort((a, b) => a.accuracy - b.accuracy).slice(0, 5),
    leaderboard: [...rows].sort((a, b) => b.score - a.score).map((r, i) => ({ rank: i + 1, ...r })),
  };
}
