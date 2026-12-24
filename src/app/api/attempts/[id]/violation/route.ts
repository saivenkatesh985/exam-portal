import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { violationSchema } from "@/lib/validation";
import { recordViolation } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["STUDENT"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => violationSchema.parse(b));
  return NextResponse.json(await recordViolation(id, input, user));
});
