import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { getActiveAttemptDeadline } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["STUDENT"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await getActiveAttemptDeadline(id, user));
});
