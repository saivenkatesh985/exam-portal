import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { assertExamManageable } from "@/services/exams.service";
import { formatIST } from "@/lib/date";
import { round2 } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";

function optionText(options: unknown): string[] {
  if (Array.isArray(options)) return options.map((o) => String(o ?? "").trim()).filter(Boolean);
  if (options && typeof options === "object") {
    const obj = options as Record<string, unknown>;
    if (Array.isArray(obj.left) && Array.isArray(obj.right)) {
      return [...obj.left.map(String), ...obj.right.map(String)];
    }
    return Object.keys(obj).sort().map((k) => `${k}. ${String(obj[k] ?? "")}`);
  }
  return [];
}

function csvEscape(value: string | number): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Faculty/Primary Admin question paper export — questions and options only, never answer keys. */
export async function buildQuestionPaper(examId: string, actor: AuthUser, format: "pdf" | "csv") {
  const exam = await assertExamManageable(examId, actor);
  const questions = await prisma.question.findMany({ where: { examId }, orderBy: { orderIndex: "asc" } });
  if (questions.length === 0) throw new HttpError(400, "This exam has no questions to export");

  const generatedAtIst = formatIST(new Date(), { hour: "2-digit", minute: "2-digit", hour12: true });
  const safeTitle = exam.title.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "exam";

  if (format === "csv") {
    const lines = [["Q#", "Type", "Marks", "Question", "Option A", "Option B", "Option C", "Option D", "More Options"].map(csvEscape).join(",")];
    questions.forEach((q, i) => {
      const opts = optionText(q.options);
      lines.push([
        i + 1, q.type, round2(q.marks), q.prompt.replace(/\{\{\s*blank\s*\}\}/gi, "______"),
        opts[0] ?? "", opts[1] ?? "", opts[2] ?? "", opts[3] ?? "", opts.slice(4).join(" | "),
      ].map(csvEscape).join(","));
    });
    return {
      data: Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8"),
      contentType: "text/csv; charset=utf-8",
      filename: `question_paper_${safeTitle}.csv`,
    };
  }

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setProperties({ title: `${exam.title} — Question Paper`, creator: "MRDU Exam Portal" });
  const logoPath = path.join(process.cwd(), "public", "images", "mrdu-logo.png");
  if (existsSync(logoPath)) {
    doc.addImage(`data:image/png;base64,${readFileSync(logoPath).toString("base64")}`, "PNG", 40, 32, 44, 46);
  }
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text("MALLA REDDY (MR) DEEMED TO BE UNIVERSITY", 94, 48);
  doc.setFontSize(11);
  doc.setTextColor(5, 150, 105);
  doc.text("Examination Question Paper", 94, 64);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${generatedAtIst}  |  Faculty copy — no answer key`, 40, 94);

  autoTable(doc, {
    startY: 106,
    head: [[
      "Exam", exam.title, "Subject", exam.subject,
      "Duration", `${exam.durationMinutes} min`, "Total Marks", `${round2(exam.totalMarks)}`,
    ]],
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 4, textColor: [30, 41, 59] },
    headStyles: { fontStyle: "bold", textColor: [15, 23, 42] },
    margin: { left: 40, right: 40 },
  });

  if (exam.instructions) {
    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`Instructions: ${exam.instructions}`, 40, y, { maxWidth: 515 });
  }

  const rows = questions.map((q, i) => {
    const opts = optionText(q.options);
    const optionLines = opts.map((o, idx) => `${String.fromCharCode(65 + idx)}. ${o}`).join("\n");
    return [
      String(i + 1),
      `${q.prompt.replace(/\{\{\s*blank\s*\}\}/gi, "______")}${optionLines ? `\n${optionLines}` : ""}`,
      `${round2(q.marks)}`,
      q.type.replace(/_/g, " "),
    ];
  });

  autoTable(doc, {
    startY: ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140) + 20,
    head: [["Q#", "Question & Options", "Marks", "Type"]],
    body: rows,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 6, valign: "top", textColor: [30, 41, 59] },
    headStyles: { fillColor: [5, 150, 105], textColor: 255, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 360 }, 2: { cellWidth: 50 }, 3: { cellWidth: 70 } },
    margin: { left: 40, right: 40 },
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`MRDU Exam Portal · Question Paper · ${exam.title} · Page ${p}/${pages}`, 40, doc.internal.pageSize.getHeight() - 20);
  }

  return {
    data: Buffer.from(doc.output("arraybuffer")),
    contentType: "application/pdf",
    filename: `question_paper_${safeTitle}.pdf`,
  };
}
