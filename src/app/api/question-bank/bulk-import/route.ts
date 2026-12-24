import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { bulkImportRequestSchema } from "@/lib/validation";
import { bulkImportToBank } from "@/services/bulk-import.service";

export const POST = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => bulkImportRequestSchema.parse(b));
  return NextResponse.json(await bulkImportToBank(input, user));
});
