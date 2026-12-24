import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { examSchema } from "@/lib/validation";
import { createExam, listExams } from "@/services/exams.service";
import { finalizeExpiredAttempts } from "@/services/attempts.service";

export const GET = withAuth(undefined, async (_request, _ctx, user) => {
  await finalizeExpiredAttempts();
  return NextResponse.json(await listExams(user));
});

export const POST = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => examSchema.parse(b));
  const created = await createExam(input, user);
  return NextResponse.json(created, { status: 201 });
});
