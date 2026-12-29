import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { prisma } from "@/lib/db";
import { attemptDeadline } from "@/services/attempts.service";

/** Returns the Student's active, unexpired IN_PROGRESS attempt so the shell can hide navigation/logout. */
export const GET = withAuth(["STUDENT"], async (_request, _ctx, actor) => {
  const attempt = await prisma.attempt.findFirst({
    where: { studentId: actor.id, status: "IN_PROGRESS" },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      examId: true,
      startedAt: true,
      extraMinutes: true,
      exam: { select: { durationMinutes: true, endTime: true, timingMode: true, isPublished: true } },
    },
  });
  if (!attempt || !attempt.exam.isPublished) {
    return NextResponse.json({ activeExamId: null, attemptId: null });
  }
  const deadline = attemptDeadline(attempt, attempt.exam);
  if (deadline.getTime() <= Date.now()) {
    return NextResponse.json({ activeExamId: null, attemptId: null });
  }
  return NextResponse.json({ activeExamId: attempt.examId, attemptId: attempt.id });
});
