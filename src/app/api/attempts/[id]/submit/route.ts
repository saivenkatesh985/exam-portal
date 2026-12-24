import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { submitAttempt } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["STUDENT"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await submitAttempt(id, user));
});
