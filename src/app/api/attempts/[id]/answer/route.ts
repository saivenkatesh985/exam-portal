import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { saveAnswerSchema } from "@/lib/validation";
import { saveAnswer } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth<Ctx>(["STUDENT"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => saveAnswerSchema.parse(b));
  return NextResponse.json(await saveAnswer(id, input, user));
});
