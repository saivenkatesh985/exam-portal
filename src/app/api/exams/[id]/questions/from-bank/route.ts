import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { importFromBankSchema } from "@/lib/validation";
import { importBankItemsToExam } from "@/services/question-bank.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => importFromBankSchema.parse(b));
  return NextResponse.json(await importBankItemsToExam(id, input, user), { status: 201 });
});
