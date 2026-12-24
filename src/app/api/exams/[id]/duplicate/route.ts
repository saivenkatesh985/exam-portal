import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { duplicateExam } from "@/services/exams.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await duplicateExam(id, user), { status: 201 });
});
