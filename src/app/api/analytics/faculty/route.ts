import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAuth } from "@/lib/http";
import { getInstructorClassIds } from "@/services/exams.service";
import { buildMarkRows } from "@/services/marks.service";
import { passRate } from "@/lib/analytics";

export const GET = withAuth(["ADMIN", "FACULTY"], async (_request, _ctx, user) => {
  const classIds = user.role === "ADMIN" ? [] : await getInstructorClassIds(user.id);
  const examWhere =
    user.role === "ADMIN"
      ? {}
      : { OR: [{ createdById: user.id }, ...(classIds.length ? [{ classId: { in: classIds } }] : [])] };

  const [myExams, liveExams, pendingReviews, students, rows] = await Promise.all([
    prisma.exam.count({ where: examWhere }),
    prisma.exam.count({
      where: {
        ...examWhere,
        isPublished: true,
        isLocked: false,
        startTime: { lte: new Date() },
        endTime: { gte: new Date() },
      },
    }),
    prisma.attempt.count({ where: { status: "SUBMITTED", exam: examWhere } }),
    user.role === "FACULTY" && classIds.length === 0
      ? Promise.resolve(0)
      : prisma.user.count({
          where: {
            role: "STUDENT",
            ...(user.role === "FACULTY" ? { enrollments: { some: { classId: { in: classIds }, roleInClass: "STUDENT" } } } : {}),
          },
        }),
    buildMarkRows({}, user),
  ]);

  return NextResponse.json({
    kpis: {
      myExams,
      liveExamsNow: liveExams,
      pendingManualReviews: pendingReviews,
      students,
      passRate: passRate(rows),
      gradedSubmissions: rows.length,
    },
    recentMarks: rows.slice(0, 8),
  });
});
