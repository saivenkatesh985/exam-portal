import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { questionSchema } from "@/lib/validation";
import { createQuestion } from "@/services/exams.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => questionSchema.parse(b));
  return NextResponse.json(await createQuestion(id, input, user), { status: 201 });
});
