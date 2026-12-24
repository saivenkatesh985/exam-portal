import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { questionSchema } from "@/lib/validation";
import { deleteQuestion, updateQuestion } from "@/services/exams.service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => questionSchema.partial().parse(b));
  return NextResponse.json(await updateQuestion(id, input, user));
});

export const DELETE = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await deleteQuestion(id, user));
});
