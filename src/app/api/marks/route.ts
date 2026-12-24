import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { reportFiltersSchema } from "@/lib/validation";
import { listSubmissions } from "@/services/marks.service";

export const GET = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const sp = new URL(request.url).searchParams;
  const filters = reportFiltersSchema.parse(Object.fromEntries(sp.entries()));
  return NextResponse.json(
    await listSubmissions(
      {
        examId: sp.get("examId") || undefined,
        classId: sp.get("classId") || undefined,
        studentId: sp.get("studentId") || undefined,
        ...filters,
      },
      user
    )
  );
});
