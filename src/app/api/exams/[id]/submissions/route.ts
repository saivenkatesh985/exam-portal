import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAuth } from "@/lib/http";
import { assertExamManageable } from "@/services/exams.service";

type Ctx = { params: Promise<{ id: string }> };

/** Full attempt + answer data for faculty grading queue (server-enforced ownership). */
export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  await assertExamManageable(id, user);
  const attempts = await prisma.attempt.findMany({
    where: { examId: id, status: { not: "IN_PROGRESS" } },
    orderBy: { startedAt: "asc" },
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
      answers: { include: { question: true } },
    },
  });
  return NextResponse.json(attempts);
});
