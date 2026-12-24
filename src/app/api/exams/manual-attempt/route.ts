import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { manualAttemptSchema } from "@/lib/validation";
import { grantManualAttempt } from "@/services/manual-attempt.service";

export const POST = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => manualAttemptSchema.parse(b));
  return NextResponse.json(await grantManualAttempt(input, user));
});
