import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { getAttemptForTaking } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["STUDENT"], async (request, { params }, user) => {
  const { id } = await params;
  const attemptId = new URL(request.url).searchParams.get("attemptId") || undefined;
  return NextResponse.json(await getAttemptForTaking(id, user, attemptId));
});
