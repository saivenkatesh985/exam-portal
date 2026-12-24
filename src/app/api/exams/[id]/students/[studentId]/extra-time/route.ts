import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { extraTimeSchema } from "@/lib/validation";
import { grantExtraTime } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string; studentId: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id, studentId } = await params;
  const input = await request.json().then((b) => extraTimeSchema.parse(b));
  return NextResponse.json(await grantExtraTime(id, studentId, input, user));
});
