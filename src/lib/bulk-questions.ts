import * as XLSX from "xlsx";
import type { Difficulty, QuestionType } from "@/lib/validation";
import { normalizeOptionKeys } from "@/lib/marks-schema";
import {
  MCQ_MULTIPLE_SHEET,
  parseMarksSchemaFromRow,
  validateMcqMultipleRow,
  type FieldError,
} from "@/lib/question-import-templates";

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being", "of", "to", "in", "on", "at",
  "for", "with", "by", "from", "as", "and", "or", "that", "this", "these", "those", "it", "its", "what",
  "which", "who", "whom", "how", "when", "where", "do", "does", "did", "can", "will", "would", "should",
]);

/** Lowercase, strip HTML & {{blank}}, normalize Unicode whitespace/quotes/dashes, strip punctuation. */
export function normalizePrompt(prompt: string, stripStopwords = false): string {
  let s = String(prompt ?? "")
    .toLowerCase()
    .replace(/<[^>]*>/g, " ")
    .replace(/\{\{\s*blank\s*\}\}/gi, " blank ")
    .replace(/[\u2018\u2019\u201C\u201D\u201E\u201F\u2032\u2033]/g, "'")
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, " ")
    .replace(/[\u00A0\u2000-\u200A\u2028\u2029\u3000]/g, " ")
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (stripStopwords) {
    s = s
      .split(" ")
      .filter((w) => w && !STOPWORDS.has(w))
      .join(" ");
  }
  return s;
}

function bigrams(tokens: string[]): Set<string> {
  const out = new Set<string>();
  if (tokens.length === 1) out.add(tokens[0]);
  for (let i = 0; i < tokens.length - 1; i++) out.add(`${tokens[i]} ${tokens[i + 1]}`);
  return out;
}

function charTrigrams(text: string): Set<string> {
  const s = ` ${text} `;
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) out.add(s.slice(i, i + 3));
  return out;
}

/** Combined Dice (word bigrams + character trigrams) and Jaccard (words) similarity in [0, 1]. */
export function promptSimilarity(a: string, b: string): number {
  const na = normalizePrompt(a, true);
  const nb = normalizePrompt(b, true);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = na.split(" ");
  const tb = nb.split(" ");
  const sa = new Set(ta);
  const sb = new Set(tb);
  let intersectWords = 0;
  for (const t of sa) if (sb.has(t)) intersectWords++;
  const jaccard = intersectWords / (sa.size + sb.size - intersectWords || 1);
  const ba = bigrams(ta);
  const bb = bigrams(tb);
  let intersectBi = 0;
  for (const g of ba) if (bb.has(g)) intersectBi++;
  const dice = (2 * intersectBi) / (ba.size + bb.size || 1);
  const ca = charTrigrams(na);
  const cb = charTrigrams(nb);
  let intersectCh = 0;
  for (const g of ca) if (cb.has(g)) intersectCh++;
  const charDice = (2 * intersectCh) / (ca.size + cb.size || 1);
  const containment = intersectWords / Math.min(sa.size, sb.size || 1);
  let score = 0.4 * dice + 0.25 * jaccard + 0.35 * charDice;
  // Short prompts with one extra trailing word are still near-duplicates when all
  // content words overlap and character-level overlap is high.
  if (containment >= 1 && charDice >= 0.7) score = Math.max(score, 0.9);
  return Math.round(score * 1000) / 1000;
}

export interface ParsedBulkRow {
  rowNumber?: number;
  type: QuestionType;
  prompt: string;
  options?: unknown;
  correctAnswer?: unknown;
  correctOptions?: unknown;
  marksSchema?: unknown;
  fieldErrors?: FieldError[];
  acceptedBlanks?: unknown;
  partialCredit?: boolean;
  marks: number;
  negativeMarks: number;
  difficulty: Difficulty;
  subject?: string;
  topic?: string;
  explanation?: string | null;
  imageUrl?: string | null;
  warnings: string[];
  errors: string[];
  decision?: "import" | "skip";
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  mcq_single: "MCQ_SINGLE", mcq: "MCQ_SINGLE", single: "MCQ_SINGLE", single_choice: "MCQ_SINGLE", mcqsingle: "MCQ_SINGLE",
  mcq_multi: "MCQ_MULTI", multi: "MCQ_MULTI", mcqmulti: "MCQ_MULTI",
  mcq_multiple: "MCQ_MULTIPLE", multiple_choice: "MCQ_MULTIPLE", multiple: "MCQ_MULTIPLE",
  multiselect: "MCQ_MULTIPLE", "multiple_select": "MCQ_MULTIPLE", "select_all": "MCQ_MULTIPLE",
  "select_all_that_apply": "MCQ_MULTIPLE", mcqmultiple: "MCQ_MULTIPLE",
  fill_blank: "FILL_BLANK", fill: "FILL_BLANK", fill_in_the_blank: "FILL_BLANK", blanks: "FILL_BLANK", fillblank: "FILL_BLANK",
  true_false: "TRUE_FALSE", tf: "TRUE_FALSE", "true/false": "TRUE_FALSE", truefalse: "TRUE_FALSE", boolean: "TRUE_FALSE",
  short_answer: "SHORT_ANSWER", short: "SHORT_ANSWER", "short answer": "SHORT_ANSWER", shortanswer: "SHORT_ANSWER",
  descriptive: "DESCRIPTIVE", essay: "DESCRIPTIVE", long_answer: "DESCRIPTIVE",
  matching: "MATCHING", match: "MATCHING", "match the following": "MATCHING",
};

function splitList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  return String(value ?? "")
    .split(/[|;]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function parseOptions(raw: unknown, row: Record<string, unknown>): string[] {
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean);
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return []; // MATCHING object
  const explicit = ["optionA", "optionB", "optionC", "optionD", "optionE", "optionF"]
    .map((key) => row[key] ?? row[key.toLowerCase()] ?? row[key.toUpperCase()])
    .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
    .map((v) => String(v).trim());
  if (explicit.length > 0) return explicit;
  return splitList(raw);
}

function resolveAnswerIndex(answer: string, options: string[], warnings: string[]): number | null {
  const a = answer.trim();
  if (!a) return null;
  if (/^\d+$/.test(a)) {
    const idx = Number(a);
    // Accept 1-based A/B/C/D notation (1..4) or explicit 0-based index.
    const candidate = idx >= 1 && idx <= options.length ? idx - 1 : idx;
    if (candidate >= 0 && candidate < options.length) return candidate;
    warnings.push(`Answer index "${a}" out of range`);
    return null;
  }
  if (/^[A-Z]$/i.test(a)) {
    const idx = a.toUpperCase().charCodeAt(0) - 65;
    if (idx < options.length) return idx;
    warnings.push(`Answer letter "${a}" out of range`);
    return null;
  }
  const byText = options.findIndex((o) => o.toLowerCase() === a.toLowerCase());
  if (byText >= 0) return byText;
  warnings.push(`Answer "${a}" did not match any option`);
  return null;
}

function parseCorrectAnswer(type: QuestionType, raw: unknown, options: string[], warnings: string[]): unknown {
  if (type === "TRUE_FALSE") {
    const s = String(raw ?? "").trim().toUpperCase();
    if (["TRUE", "T", "YES", "1"].includes(s)) return true;
    if (["FALSE", "F", "NO", "0"].includes(s)) return false;
    warnings.push("TRUE_FALSE answer normalized to false");
    return false;
  }
  if (type === "MCQ_SINGLE") {
    if (typeof raw === "number") return raw >= 0 && raw < options.length ? raw : null;
    return resolveAnswerIndex(String(raw ?? ""), options, warnings);
  }
  if (type === "MCQ_MULTI") {
    const parts = splitList(raw);
    const indices = parts.map((p) => resolveAnswerIndex(p, options, warnings)).filter((i): i is number => i !== null);
    return Array.from(new Set(indices)).sort((a, b) => a - b);
  }
  if (type === "FILL_BLANK") {
    // Pipe separates blanks, comma/slash separates synonyms within a blank.
    const blanks = String(raw ?? "")
      .split("|")
      .map((b) => b.split(/[,/]/).map((s) => s.trim()).filter(Boolean))
      .filter((b) => b.length > 0);
    return blanks;
  }
  if (type === "SHORT_ANSWER") return splitList(raw);
  if (type === "MATCHING") {
    if (typeof raw === "object" && raw !== null) return raw;
    return splitList(raw).map((s) => Number(s)).filter((n) => Number.isInteger(n) && n >= 0);
  }
  return null;
}

function normalizeHeader(key: unknown): string {
  return String(key ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

/** Parses a .csv, .xlsx or .xls ArrayBuffer into normalized question row payloads (max 500 rows). */
export function parseBulkWorkbook(buffer: ArrayBuffer | Uint8Array, sourceName = "upload"): ParsedBulkRow[] {
  const wb = XLSX.read(buffer, { type: "array", cellDates: false });
  const sheet = wb.Sheets[MCQ_MULTIPLE_SHEET] ?? wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error("Workbook has no sheets");
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", blankrows: false });
  if (matrix.length < 2) throw new Error("File must contain a header row and at least one data row");
  if (matrix.length - 1 > 500) throw new Error("Row limit exceeded: maximum 500 questions per upload");

  const header = matrix[0].map(normalizeHeader);
  const idx = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const iType = idx("type", "questiontype");
  const iPrompt = idx("prompt", "question", "questiontext");
  const iOptions = idx("options", "optionlist");
  const iCorrect = idx("correctanswer", "correctoptions", "answer", "answers");
  const iAccepted = idx("acceptedblanks", "acceptedanswers");
  const iPartial = idx("partialcredit");
  const iMarks = idx("marks", "mark");
  const iNeg = idx("negativemarks", "negative");
  const iSubject = idx("subject");
  const iTopic = idx("topic");
  const iDifficulty = idx("difficulty");
  const iExplanation = idx("explanation");
  const iImage = idx("imageurl", "image");

  const out: ParsedBulkRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r] ?? [];
    const row: Record<string, unknown> = {};
    header.forEach((h, ci) => (row[h] = line[ci]));
    const get = (i: number) => (i >= 0 ? line[i] : undefined);
    const warnings: string[] = [];
    const errors: string[] = [];

    const rawType = String(get(iType) ?? "").trim().toLowerCase().replace(/\s+/g, "_");
    const type = TYPE_ALIASES[rawType] ?? TYPE_ALIASES[rawType.replace(/_/g, " ")] ?? TYPE_ALIASES[rawType.replace(/_/g, "")];
    if (!type) errors.push(`Unsupported question type "${String(get(iType) ?? "").trim()}"`);

    const prompt = String(get(iPrompt) ?? "").trim();
    if (!prompt) errors.push("Prompt is required");

    const rawOptions = get(iOptions);
    let options: unknown = undefined;
    if (typeof rawOptions === "string" && rawOptions.trim().startsWith("{")) {
      try { options = JSON.parse(rawOptions); } catch { warnings.push("Could not parse options JSON"); }
    } else {
      const list = parseOptions(rawOptions, row);
      if (list.length) options = list;
    }

    let acceptedBlanks: unknown = undefined;
    const rawAccepted = get(iAccepted);
    if (rawAccepted !== undefined && String(rawAccepted).trim() !== "") {
      acceptedBlanks = String(rawAccepted)
        .split("|")
        .map((b) => b.split(/[,/]/).map((s) => s.trim()).filter(Boolean))
        .filter((b) => b.length > 0);
    }

    const marks = Number(get(iMarks) ?? 1);
    const negativeMarks = Number(get(iNeg) ?? 0);
    if (!Number.isFinite(marks) || marks <= 0) errors.push("Marks must be a positive number");
    if (!Number.isFinite(negativeMarks) || negativeMarks < 0) errors.push("Negative marks must be >= 0");

    let correctAnswer: unknown = null;
    let correctOptions: unknown = undefined;
    const fieldErrors: FieldError[] = [];
    if (type === "MCQ_MULTIPLE") {
      const rawCorrect = get(iCorrect);
      correctOptions = normalizeOptionKeys(rawCorrect, options);
      correctAnswer = correctOptions;
      fieldErrors.push(...validateMcqMultipleRow({ rowNumber: r + 1, options, correctAnswer: rawCorrect, marks }));
      errors.push(...fieldErrors.map((e) => e.message));
    } else if (type) {
      correctAnswer = parseCorrectAnswer(type, get(iCorrect), Array.isArray(options) ? (options as string[]) : [], warnings);
      if (type === "MCQ_SINGLE" && correctAnswer === null) errors.push("MCQ_SINGLE requires a valid correctAnswer (A/B/C/D, 1-4, or option text)");
      if (type === "MCQ_MULTI" && Array.isArray(correctAnswer) && correctAnswer.length === 0) errors.push("MCQ_MULTI requires at least one correct option");
      if (type === "FILL_BLANK") {
        const placeholders = (prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length;
        if (placeholders === 0) errors.push("FILL_BLANK prompt must contain at least one {{blank}}");
        if (Array.isArray(acceptedBlanks) && acceptedBlanks.length === 0) errors.push("FILL_BLANK requires acceptedBlanks");
      }
      if (type === "MATCHING") {
        if (!options || typeof options !== "object" || Array.isArray(options)) errors.push("MATCHING requires options JSON with left & right arrays");
      }
    }

    const rawDifficulty = String(get(iDifficulty) ?? "MEDIUM").trim().toUpperCase();
    const difficulty: Difficulty = ["EASY", "MEDIUM", "HARD"].includes(rawDifficulty) ? (rawDifficulty as Difficulty) : "MEDIUM";
    if (!["EASY", "MEDIUM", "HARD"].includes(rawDifficulty)) warnings.push(`Difficulty "${rawDifficulty}" defaulted to MEDIUM`);

    const partialRaw = get(iPartial);
    const partialCredit = partialRaw === true || String(partialRaw ?? "").trim().toUpperCase() === "TRUE";

    out.push({
      rowNumber: r + 1,
      type: type!,
      prompt,
      options,
      correctAnswer,
      correctOptions,
      marksSchema: parseMarksSchemaFromRow(row),
      fieldErrors: fieldErrors.length ? fieldErrors : undefined,
      acceptedBlanks,
      partialCredit,
      marks: Number.isFinite(marks) ? marks : 1,
      negativeMarks: Number.isFinite(negativeMarks) ? negativeMarks : 0,
      difficulty,
      subject: get(iSubject) ? String(get(iSubject)).trim() : undefined,
      topic: get(iTopic) ? String(get(iTopic)).trim() : undefined,
      explanation: get(iExplanation) ? String(get(iExplanation)).trim() : null,
      imageUrl: get(iImage) ? String(get(iImage)).trim() : null,
      warnings,
      errors,
    });
    void sourceName;
  }
  return out;
}

export interface DuplicateMatch {
  source: string;
  similarity: number;
  snippet: string;
  exact: boolean;
}

export interface BulkPreviewRow extends ParsedBulkRow {
  duplicate: DuplicateMatch | null;
  warnings: string[];
  errors: string[];
}

export interface BulkPreviewResult {
  previews: BulkPreviewRow[];
  counters: { total: number; valid: number; warnings: number; errors: number; duplicates: number };
}

/** Detects intra-file and DB near-duplicates for a set of parsed rows. */
export function detectDuplicates(
  rows: ParsedBulkRow[],
  existing: Array<{ source: string; prompt: string; type?: string; subject?: string }>
): BulkPreviewResult {
  const previews: BulkPreviewRow[] = [];
  const seenInFile: Array<{ rowNumber: number; prompt: string; type: string; subject?: string }> = [];

  for (const row of rows) {
    let best: DuplicateMatch | null = null;
    const consider = (source: string, prompt: string, similarity: number) => {
      if (!best || similarity > best.similarity) {
        best = { source, similarity, snippet: prompt.slice(0, 140), exact: similarity >= 1 };
      }
    };

    // Intra-file check (only against earlier valid rows)
    for (const prev of seenInFile) {
      const sim = promptSimilarity(row.prompt, prev.prompt);
      if (sim >= 0.85) consider(`Row ${prev.rowNumber ?? "?"}`, prev.prompt, sim);
    }
    // DB check (current exam + question bank)
    for (const ex of existing) {
      const sim = promptSimilarity(row.prompt, ex.prompt);
      if (sim >= 0.85) consider(ex.source, ex.prompt, sim);
    }

    const rowErrors = [...row.errors];
    if (!String(row.prompt ?? "").trim()) rowErrors.push("Prompt is required");
    if (!Number.isFinite(row.marks) || row.marks <= 0) rowErrors.push("Marks must be a positive number");
    if (!Number.isFinite(row.negativeMarks) || row.negativeMarks < 0) rowErrors.push("Negative marks must be >= 0");
    const warnings = [...row.warnings];
    if (best && !rowErrors.length) {
      const m = best as DuplicateMatch;
      warnings.push(`${m.exact ? "Exact duplicate" : "Near duplicate"} of ${m.source} (${Math.round(m.similarity * 100)}% match)`);
    }
    previews.push({ ...row, duplicate: best, warnings, errors: rowErrors });
    if (!rowErrors.length) seenInFile.push({ rowNumber: row.rowNumber ?? previews.length, prompt: row.prompt, type: row.type, subject: row.subject });
  }

  return {
    previews,
    counters: {
      total: rows.length,
      valid: previews.filter((p) => p.errors.length === 0).length,
      warnings: previews.filter((p) => p.warnings.length > 0).length,
      errors: previews.filter((p) => p.errors.length > 0).length,
      duplicates: previews.filter((p) => p.duplicate !== null).length,
    },
  };
}

export function buildTemplateRows(): Array<Record<string, string>> {
  return [
    {
      type: "MCQ_SINGLE", prompt: "Which planet is known as the Red Planet?",
      optionA: "Venus", optionB: "Mars", optionC: "Jupiter", optionD: "Mercury",
      correctAnswer: "B", marks: "2", negativeMarks: "0.5", subject: "General Science", topic: "Astronomy",
      difficulty: "EASY", explanation: "Mars appears red due to iron oxide.",
    },
    {
      type: "MCQ_MULTI", prompt: "Select all prime numbers.", options: "2|3|4|5",
      correctAnswer: "A|B|D", partialCredit: "TRUE", marks: "3", negativeMarks: "0",
      subject: "Mathematics", topic: "Number Theory", difficulty: "MEDIUM", explanation: "2, 3, 5 are prime.",
    },
    {
      type: "TRUE_FALSE", prompt: "The Earth revolves around the Sun.", correctAnswer: "TRUE",
      marks: "1", negativeMarks: "0.25", subject: "General Science", topic: "Astronomy", difficulty: "EASY",
    },
    {
      type: "FILL_BLANK", prompt: "The chemical symbol for gold is {{blank}} and water is {{blank}}.",
      acceptedBlanks: "Au,gold|H2O,water", marks: "2", negativeMarks: "0",
      subject: "Chemistry", topic: "Symbols", difficulty: "EASY", explanation: "Au and H2O.",
    },
    {
      type: "SHORT_ANSWER", prompt: "Name the process by which plants prepare food.",
      correctAnswer: "photosynthesis", marks: "2", negativeMarks: "0",
      subject: "Biology", topic: "Plant Nutrition", difficulty: "EASY",
    },
    {
      type: "DESCRIPTIVE", prompt: "Explain Newton's three laws of motion with examples.",
      marks: "6", negativeMarks: "0", subject: "Physics", topic: "Mechanics", difficulty: "HARD",
    },
  ];
}

export function buildTemplateCsv(): Buffer {
  const rows = buildTemplateRows();
  const headers = [
    "type", "prompt", "options", "optionA", "optionB", "optionC", "optionD",
    "correctAnswer", "acceptedBlanks", "partialCredit", "marks", "negativeMarks",
    "subject", "topic", "difficulty", "explanation",
  ];
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h] ?? "")).join(","))];
  return Buffer.from("\uFEFF" + lines.join("\r\n"), "utf8");
}

export function buildTemplateXlsx(): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(buildTemplateRows());
  XLSX.utils.book_append_sheet(wb, ws, "Questions");
  return Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
}
