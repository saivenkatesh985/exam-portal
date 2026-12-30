import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { attemptScoreUpdateSchema } from "@/lib/validation";
import { updateAttemptScore } from "@/services/marks.service";

type Ctx = { params: Promise<{ id: string }> };

/** Report-only score editing for assigned Faculty and Primary Admin (Co-Admin is rejected with 403). */
export const PATCH = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, actor) => {
  const { id } = await params;
  const input = await request.json().then((b) => attemptScoreUpdateSchema.parse(b));
  return NextResponse.json(await updateAttemptScore(id, input, actor));
});
