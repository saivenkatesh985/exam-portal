import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { questionBankItemSchema } from "@/lib/validation";
import { createQuestionBankItem, listQuestionBankItems } from "@/services/question-bank.service";

export const GET = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const sp = new URL(request.url).searchParams;
  return NextResponse.json(
    await listQuestionBankItems(
      {
        subject: sp.get("subject") || undefined,
        topic: sp.get("topic") || undefined,
        difficulty: sp.get("difficulty") || undefined,
        type: sp.get("type") || undefined,
        search: sp.get("search") || undefined,
      },
      user
    )
  );
});

export const POST = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => questionBankItemSchema.parse(b));
  return NextResponse.json(await createQuestionBankItem(input, user), { status: 201 });
});
