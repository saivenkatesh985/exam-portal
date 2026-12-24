import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { manualGradeSchema } from "@/lib/validation";
import { manualGrade } from "@/services/attempts.service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => manualGradeSchema.parse(b));
  return NextResponse.json(await manualGrade(id, input, user));
});
