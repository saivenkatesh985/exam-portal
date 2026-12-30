import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { bulkImportRequestSchema } from "@/lib/validation";
import { bulkImportToBank, bulkImportToExam, previewBulkImport } from "@/services/bulk-import.service";

type ImportRequest = {
  rows: Array<{
    rowNumber?: number;
    type: string;
    prompt: string;
    options?: unknown;
    correctAnswer?: unknown;
    correctOptions?: unknown;
    marksSchema?: unknown;
    [key: string]: unknown;
  }>;
  mode?: "valid_only" | "strict";
  duplicatePolicy?: "allow" | "skip_duplicates" | "reject_duplicates";
  saveToBank?: boolean;
  examId?: string;
  dryRun?: boolean;
};

/** Unified MCQ_MULTIPLE / MIXED_ALL_IN_ONE import endpoint with row-level dry-run preview errors. */
export const POST = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, actor) => {
  const raw = (await request.json()) as ImportRequest;
  const rawMode = raw.mode as string | undefined;
  const dryRun = Boolean(raw.dryRun || rawMode === "preview");
  const input = bulkImportRequestSchema.parse({
    ...raw,
    mode: rawMode === "preview" ? "valid_only" : rawMode,
  });

  if (dryRun) {
    const preview = await previewBulkImport(input.rows as never, raw.examId, actor);
    const fieldErrors = preview.previews.flatMap((p) => p.fieldErrors ?? []);
    return NextResponse.json({
      dryRun: true,
      counters: preview.counters,
      errors: preview.previews.flatMap((p) =>
        p.errors.map((message, i) => ({
          rowNumber: p.rowNumber ?? 0,
          field: p.fieldErrors?.[i]?.field ?? "row",
          message,
        }))
      ),
      fieldErrors,
    });
  }
  if (raw.examId) {
    return NextResponse.json(await bulkImportToExam(raw.examId, input, actor));
  }
  return NextResponse.json(await bulkImportToBank(input, actor));
});
