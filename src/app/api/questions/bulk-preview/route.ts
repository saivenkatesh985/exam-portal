import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { z } from "zod";
import { bulkImportRowSchema } from "@/lib/validation";
import { previewBulkImport } from "@/services/bulk-import.service";

const previewSchema = z.object({
  examId: z.string().optional().nullable(),
  rows: z.array(bulkImportRowSchema).min(1).max(500),
});

export const POST = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const body = previewSchema.parse(await request.json());
  return NextResponse.json(await previewBulkImport(body.rows as never, body.examId ?? undefined, user));
});
