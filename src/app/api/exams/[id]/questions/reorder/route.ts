import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { reorderQuestionsSchema } from "@/lib/validation";
import { reorderQuestions } from "@/services/exams.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => reorderQuestionsSchema.parse(b));
  return NextResponse.json(await reorderQuestions(id, input, user));
});
