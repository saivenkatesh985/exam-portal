import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { buildQuestionPaper } from "@/services/question-paper.service";

type Ctx = { params: Promise<{ id: string }> };

/** Faculty / Primary Admin: download the exam question paper (PDF or CSV), without answer keys. */
export const GET = withAuth<Ctx>(["ADMIN", "FACULTY"], async (request, { params }, actor) => {
  const { id } = await params;
  const format = new URL(request.url).searchParams.get("format") === "csv" ? "csv" : "pdf";
  const paper = await buildQuestionPaper(id, actor, format);
  return new NextResponse(new Uint8Array(paper.data), {
    status: 200,
    headers: {
      "Content-Type": paper.contentType,
      "Content-Disposition": `attachment; filename="${paper.filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
