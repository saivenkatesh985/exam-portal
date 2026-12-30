import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { buildTemplateCsv, buildTemplateXlsx } from "@/lib/bulk-questions";
import { buildMcqMultipleTemplateCsv, buildQuestionImportTemplateXlsx } from "@/lib/question-import-templates";

export const GET = withAuth(["ADMIN", "FACULTY"], async (request) => {
  const params = new URL(request.url).searchParams;
  const format = params.get("format") || "csv";
  const template = params.get("template") || "mixed";
  const isMcqMultiple = template.toLowerCase() === "mcq_multiple";
  const data = format === "xlsx"
    ? buildQuestionImportTemplateXlsx()
    : isMcqMultiple
      ? buildMcqMultipleTemplateCsv()
      : buildTemplateCsv();
  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type":
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${isMcqMultiple ? "mcq_multiple_template" : "question_import_template"}.${format === "xlsx" ? "xlsx" : "csv"}"`,
    },
  });
});
