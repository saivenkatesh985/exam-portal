import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { buildTemplateCsv, buildTemplateXlsx } from "@/lib/bulk-questions";

export const GET = withAuth(["ADMIN", "FACULTY"], async (request) => {
  const format = new URL(request.url).searchParams.get("format") || "csv";
  const data = format === "xlsx" ? buildTemplateXlsx() : buildTemplateCsv();
  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type":
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="question_import_template.${format === "xlsx" ? "xlsx" : "csv"}"`,
    },
  });
});
