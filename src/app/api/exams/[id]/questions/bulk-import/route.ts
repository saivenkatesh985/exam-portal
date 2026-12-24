import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { bulkImportRequestSchema } from "@/lib/validation";
import { bulkImportToExam } from "@/services/bulk-import.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => bulkImportRequestSchema.parse(b));
  return NextResponse.json(await bulkImportToExam(id, input, user));
});
