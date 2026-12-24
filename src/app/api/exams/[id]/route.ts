import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { updateExamSchema } from "@/lib/validation";
import { deleteExam, getExamDetail, updateExam } from "@/services/exams.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(undefined, async (request, { params }, user) => {
  const { id } = await params;
  const withQuestions = new URL(request.url).searchParams.get("questions") !== "false";
  return NextResponse.json(await getExamDetail(id, user, withQuestions));
});

export const PATCH = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => updateExamSchema.parse(b));
  return NextResponse.json(await updateExam(id, input, user));
});

export const DELETE = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await deleteExam(id, user));
});
