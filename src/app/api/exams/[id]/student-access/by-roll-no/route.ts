import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { lookupStudentAccess } from "@/services/manual-attempt.service";
import { updateExternalAccessByRollNo } from "@/services/student-access.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const rollNo = new URL(request.url).searchParams.get("rollNo") || "";
  if (!rollNo.trim()) return NextResponse.json(null);
  return NextResponse.json(await lookupStudentAccess(id, rollNo, user));
});

/** Bulk external access grant / disable by Roll No(s) — multiple students at once. */
export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const body = await request.json().catch(() => ({})) as { rollNos?: string | string[]; action?: string; note?: string };
  const action = body.action === "disable" ? "disable" : "grant";
  const raw = Array.isArray(body.rollNos) ? body.rollNos.join(",") : body.rollNos || "";
  return NextResponse.json(await updateExternalAccessByRollNo(id, raw, action, body.note, user));
});
