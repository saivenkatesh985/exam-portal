import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { lookupStudentAccess } from "@/services/manual-attempt.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const rollNo = new URL(request.url).searchParams.get("rollNo") || "";
  if (!rollNo.trim()) return NextResponse.json(null);
  return NextResponse.json(await lookupStudentAccess(id, rollNo, user));
});
