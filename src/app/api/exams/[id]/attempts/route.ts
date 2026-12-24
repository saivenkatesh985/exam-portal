import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { startAttemptSchema } from "@/lib/validation";
import { assertExamManageable } from "@/services/exams.service";
import { listSubmissions } from "@/services/marks.service";
import { startOrResumeAttempt } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  await assertExamManageable(id, user);
  return NextResponse.json(await listSubmissions({ examId: id }, user));
});

export const POST = withAuth<Ctx>(["STUDENT"], async (request, { params }, user) => {
  const { id } = await params;
  let accessKey: string | null | undefined;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed = startAttemptSchema.parse(JSON.parse(raw));
      accessKey = parsed.accessKey;
    }
  } catch (err) {
    if (err instanceof SyntaxError) {
      accessKey = undefined;
    } else {
      throw err;
    }
  }
  return NextResponse.json(await startOrResumeAttempt(id, user, accessKey));
});
