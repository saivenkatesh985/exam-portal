import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { studentAccessUpdateSchema } from "@/lib/validation";
import { listStudentAccess, updateStudentAccess } from "@/services/student-access.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await listStudentAccess(id, user));
});

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => studentAccessUpdateSchema.parse(b));
  return NextResponse.json(await updateStudentAccess(id, input, user));
});

export const PUT = POST;
