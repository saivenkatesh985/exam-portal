import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { grantAttemptSchema } from "@/lib/validation";
import { grantBonusAttempt } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string; studentId: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id, studentId } = await params;
  const input = await request.json().then((b) => grantAttemptSchema.parse(b));
  return NextResponse.json(await grantBonusAttempt(id, studentId, input, user));
});
