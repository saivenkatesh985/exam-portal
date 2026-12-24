import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { getExamAttemptDetail } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string; attemptId: string }> };

/** Full read-only student response sheet for the exam's owning faculty or admin. */
export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id, attemptId } = await params;
  return NextResponse.json(await getExamAttemptDetail(id, attemptId, user));
});
