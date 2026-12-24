import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { questionBankItemSchema } from "@/lib/validation";
import { deleteQuestionBankItem, updateQuestionBankItem } from "@/services/question-bank.service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => questionBankItemSchema.partial().parse(b));
  return NextResponse.json(await updateQuestionBankItem(id, input, user));
});

export const DELETE = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await deleteQuestionBankItem(id, user));
});
