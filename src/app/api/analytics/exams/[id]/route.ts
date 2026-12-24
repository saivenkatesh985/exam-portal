import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { getExamAnalytics } from "@/services/analytics.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await getExamAnalytics(id, user));
});
