import * as XLSX from "xlsx";
import { normalizeOptionKeys } from "@/lib/marks-schema";
import { buildTemplateRows } from "@/lib/bulk-questions";

export const MCQ_MULTIPLE_HEADERS = [
  "type", "prompt", "options", "optionA", "optionB", "optionC", "optionD",
  "correctAnswer", "correctOptions",
  "marksPerQuestion", "partialCreditEnabled", "partialCreditMode",
  "negativeMarkingEnabled", "negativeMarksPerWrong", "clampToZero",
  "marks", "negativeMarks", "subject", "topic", "difficulty", "explanation",
];

export const MCQ_MULTIPLE_SHEET = "MCQ_MULTIPLE";
export const MIXED_ALL_IN_ONE_SHEET = "MIXED_ALL_IN_ONE";

export function buildMcqMultipleTemplateRows(): Array<Record<string, string>> {
  return [
    {
      type: "MCQ_MULTIPLE",
      prompt: "Select all prime numbers.",
      options: "2|3|4|5",
      correctAnswer: "A|B|D",
      correctOptions: "A|B|D",
      marksPerQuestion: "3",
      partialCreditEnabled: "TRUE",
      partialCreditMode: "PROPORTIONAL",
      negativeMarkingEnabled: "FALSE",
      negativeMarksPerWrong: "0",
      clampToZero: "TRUE",
      marks: "3",
      negativeMarks: "0",
      subject: "Mathematics",
      topic: "Number Theory",
      difficulty: "MEDIUM",
      explanation: "2, 3 and 5 are prime; 4 is not.",
    },
    {
      type: "MCQ_MULTIPLE",
      prompt: "Which of these are programming languages?",
      options: "Python|HTML|Java|CSS",
      correctAnswer: "A|C",
      correctOptions: "A|C",
      marksPerQuestion: "2",
      partialCreditEnabled: "TRUE",
      partialCreditMode: "ALL_OR_NOTHING_ON_WRONG",
      negativeMarkingEnabled: "TRUE",
      negativeMarksPerWrong: "0.5",
      clampToZero: "TRUE",
      marks: "2",
      negativeMarks: "0.5",
      subject: "Computer Science",
      topic: "Languages",
      difficulty: "EASY",
      explanation: "Python and Java are programming languages.",
    },
  ];
}

export function buildMcqMultipleTemplateCsv(): Buffer {
  const rows = buildMcqMultipleTemplateRows();
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [MCQ_MULTIPLE_HEADERS.join(","), ...rows.map((r) => MCQ_MULTIPLE_HEADERS.map((h) => esc(r[h] ?? "")).join(","))];
  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

/** Workbook containing both a dedicated MCQ_MULTIPLE sheet and a MIXED_ALL_IN_ONE sheet. */
export function buildQuestionImportTemplateXlsx(): Buffer {
  const wb = XLSX.utils.book_new();
  const mcqSheet = XLSX.utils.json_to_sheet(buildMcqMultipleTemplateRows());
  XLSX.utils.book_append_sheet(wb, mcqSheet, MCQ_MULTIPLE_SHEET);
  const mixedSheet = XLSX.utils.json_to_sheet([
    ...buildTemplateRows(),
    buildMcqMultipleTemplateRows()[0],
  ]);
  XLSX.utils.book_append_sheet(wb, mixedSheet, MIXED_ALL_IN_ONE_SHEET);
  return Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
}

export interface FieldError {
  rowNumber: number;
  field: string;
  message: string;
}

/** Parses FULL_MARKS_SCHEMA fields from an import row; returns null when none are set. */
export function parseMarksSchemaFromRow(row: Record<string, unknown>): Record<string, unknown> | null {
  const get = (...keys: string[]) => {
    for (const key of keys) {
      const direct = row[key] ?? row[key.toLowerCase()] ?? row[key.toUpperCase()];
      if (direct !== undefined && direct !== null && String(direct).trim() !== "") return direct;
    }
    return undefined;
  };
  const marksPerQuestion = get("marksPerQuestion", "marks");
  const partialCreditEnabled = get("partialCreditEnabled", "partialCredit");
  const partialCreditMode = get("partialCreditMode");
  const negativeMarkingEnabled = get("negativeMarkingEnabled");
  const negativeMarksPerWrong = get("negativeMarksPerWrong", "negativeMarks");
  const clampToZero = get("clampToZero");
  if (
    marksPerQuestion === undefined &&
    partialCreditEnabled === undefined &&
    partialCreditMode === undefined &&
    negativeMarkingEnabled === undefined &&
    negativeMarksPerWrong === undefined &&
    clampToZero === undefined
  ) {
    return null;
  }
  const bool = (v: unknown, fallback: boolean) =>
    v === undefined ? fallback : v === true || String(v).trim().toUpperCase() === "TRUE";
  const num = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const modeRaw = String(partialCreditMode ?? "").trim().toUpperCase();
  const mode = ["NONE", "PROPORTIONAL", "ALL_OR_NOTHING_ON_WRONG"].includes(modeRaw)
    ? modeRaw
    : bool(partialCreditEnabled, false)
      ? "PROPORTIONAL"
      : "NONE";
  return {
    schemaType: "FULL_MARKS_SCHEMA",
    marksPerQuestion: num(marksPerQuestion, 1),
    partialCreditEnabled: bool(partialCreditEnabled, false),
    partialCreditMode: mode,
    negativeMarkingEnabled: bool(negativeMarkingEnabled, false),
    negativeMarksPerWrong: num(negativeMarksPerWrong, 0),
    clampToZero: bool(clampToZero, true),
  };
}

/** Row-level validation for MCQ_MULTIPLE return errors without aborting valid rows. */
export function validateMcqMultipleRow(params: {
  rowNumber: number;
  options: unknown;
  correctAnswer: unknown;
  marks: number;
}): FieldError[] {
  const errors: FieldError[] = [];
  const optionList = Array.isArray(params.options)
    ? params.options.map((v) => String(v ?? "").trim()).filter(Boolean)
    : [];
  if (optionList.length < 2) {
    errors.push({ rowNumber: params.rowNumber, field: "options", message: "MCQ_MULTIPLE requires at least 2 non-empty options" });
  }
  const correct = normalizeOptionKeys(params.correctAnswer, params.options);
  if (correct.length === 0) {
    errors.push({ rowNumber: params.rowNumber, field: "correctOptions", message: "MCQ_MULTIPLE requires at least 1 valid correctOptions entry" });
  }
  const validKeys = new Set(optionList.map((_, i) => String.fromCharCode(65 + i)));
  const outOfRange = correct.filter((k) => !validKeys.has(k));
  if (outOfRange.length > 0 && validKeys.size > 0) {
    errors.push({ rowNumber: params.rowNumber, field: "correctOptions", message: `Correct option(s) ${outOfRange.join(", ")} are outside A–${String.fromCharCode(64 + validKeys.size)}` });
  }
  if (!Number.isFinite(params.marks) || params.marks <= 0) {
    errors.push({ rowNumber: params.rowNumber, field: "marks", message: "Marks must be greater than 0" });
  }
  return errors;
}
