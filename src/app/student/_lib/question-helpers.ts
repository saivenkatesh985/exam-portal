/** Shared question types, parsing guards, and answer formatting for student pages. */
import { normalizeOptionKeys } from "@/lib/marks-schema";

export type QuestionType =
  | "MCQ_SINGLE"
  | "MCQ_MULTI"
  | "MCQ_MULTIPLE"
  | "FILL_BLANK"
  | "TRUE_FALSE"
  | "SHORT_ANSWER"
  | "DESCRIPTIVE"
  | "MATCHING";

export type QuestionDifficulty = "EASY" | "MEDIUM" | "HARD";

export interface TakeQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  imageUrl: string | null;
  options: unknown;
  marks: number;
  difficulty: string;
  orderIndex: number;
  responseData: unknown;
  markedForReview: boolean;
}

export interface ResultBreakdownItem {
  questionId: string;
  orderIndex: number;
  type: QuestionType;
  prompt: string;
  imageUrl: string | null;
  options: unknown;
  marks: number;
  correctAnswer: unknown;
  acceptedBlanks: unknown;
  explanation: string | null;
  responseData: unknown;
  marksAwarded: number;
  isCorrect: boolean | null;
  isManuallyGraded: boolean;
  teacherFeedback: string | null;
}

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  MCQ_SINGLE: "Single choice",
  MCQ_MULTI: "Multiple choice",
  MCQ_MULTIPLE: "Multiple choice (Select All)",
  FILL_BLANK: "Fill in the blanks",
  TRUE_FALSE: "True / False",
  SHORT_ANSWER: "Short answer",
  DESCRIPTIVE: "Descriptive",
  MATCHING: "Matching",
};

export function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

export function asIndex(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 0);
}

export function asMatchingOptions(value: unknown): { left: string[]; right: string[] } {
  if (typeof value !== "object" || value === null) return { left: [], right: [] };
  const obj = value as Record<string, unknown>;
  return { left: asStringArray(obj.left), right: asStringArray(obj.right) };
}

export function blankCount(prompt: string): number {
  return (prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length;
}

/** -1 marks an unselected row in a MATCHING response array. */
export function normalizeMatchingResponse(value: unknown, leftLength: number): number[] {
  const incoming = asNumberArray(value);
  return Array.from({ length: leftLength }, (_, i) => incoming[i] ?? -1);
}

export function isAnswered(type: QuestionType, responseData: unknown): boolean {
  switch (type) {
    case "MCQ_SINGLE":
      return asIndex(responseData) !== null;
    case "MCQ_MULTI":
    case "MCQ_MULTIPLE":
      return asNumberArray(responseData).length > 0 || normalizeOptionKeys(responseData).length > 0;
    case "FILL_BLANK":
      return asStringArray(responseData).some((v) => v.trim().length > 0);
    case "TRUE_FALSE":
      return responseData === true || responseData === false;
    case "SHORT_ANSWER":
    case "DESCRIPTIVE":
      return typeof responseData === "string" && responseData.trim().length > 0;
    case "MATCHING":
      return Array.isArray(responseData) && responseData.some((v) => Number(v) >= 0);
    default:
      return false;
  }
}

export function matchingResponseText(
  options: unknown,
  responseData: unknown,
  blankLabel = "—"
): string {
  const { left, right } = asMatchingOptions(options);
  if (left.length === 0) return blankLabel;
  const values = Array.isArray(responseData) ? responseData : [];
  const lines = left.map((label, i) => {
    const chosen = Number(values[i]);
    const match = Number.isInteger(chosen) && chosen >= 0 ? right[chosen] : undefined;
    return `${label} → ${match ?? blankLabel}`;
  });
  return lines.join("\n");
}

export function formatStudentAnswer(
  item: Pick<ResultBreakdownItem, "type" | "prompt" | "options" | "responseData">
): string {
  const { type, prompt, options, responseData } = item;
  const choiceOptions = asStringArray(options);
  const empty = "Not answered";

  switch (type) {
    case "MCQ_SINGLE": {
      const idx = asIndex(responseData);
      return idx !== null && choiceOptions[idx] !== undefined ? choiceOptions[idx] : empty;
    }
    case "MCQ_MULTI":
    case "MCQ_MULTIPLE": {
      const keys = type === "MCQ_MULTIPLE" ? normalizeOptionKeys(responseData, options) : [];
      const indices = keys.length
        ? keys.map((k) => k.charCodeAt(0) - 65)
        : asNumberArray(responseData);
      const chosen = indices.map((i) => choiceOptions[i]).filter((v): v is string => v !== undefined);
      return chosen.length ? chosen.join(", ") : empty;
    }
    case "FILL_BLANK": {
      const values = asStringArray(responseData);
      const count = Math.max(blankCount(prompt), values.length);
      if (count === 0) return values.join(", ") || empty;
      return Array.from({ length: count }, (_, i) => `Blank ${i + 1}: ${values[i]?.trim() || "—"}`).join("\n");
    }
    case "TRUE_FALSE":
      if (responseData === true) return "True";
      if (responseData === false) return "False";
      return empty;
    case "SHORT_ANSWER":
    case "DESCRIPTIVE":
      return typeof responseData === "string" && responseData.trim() ? responseData.trim() : empty;
    case "MATCHING": {
      const { left } = asMatchingOptions(options);
      return matchingResponseText(options, responseData, left.length ? "—" : empty);
    }
    default:
      return empty;
  }
}

export function formatCorrectAnswer(
  item: Pick<ResultBreakdownItem, "type" | "prompt" | "options" | "correctAnswer" | "acceptedBlanks">
): string {
  const { type, prompt, options, correctAnswer, acceptedBlanks } = item;
  const choiceOptions = asStringArray(options);

  switch (type) {
    case "MCQ_SINGLE": {
      const idx = asIndex(correctAnswer);
      return idx !== null && choiceOptions[idx] !== undefined ? choiceOptions[idx] : "—";
    }
    case "MCQ_MULTI":
    case "MCQ_MULTIPLE": {
      const keys = type === "MCQ_MULTIPLE" ? normalizeOptionKeys(correctAnswer, options) : [];
      const indices = keys.length ? keys.map((k) => k.charCodeAt(0) - 65) : asNumberArray(correctAnswer);
      const chosen = indices.map((i) => choiceOptions[i]).filter((v): v is string => v !== undefined);
      return chosen.length ? chosen.join(", ") : "—";
    }
    case "FILL_BLANK": {
      const groups: string[][] = Array.isArray(acceptedBlanks)
        ? acceptedBlanks.map((entry) => asStringArray(entry))
        : [];
      if (groups.length === 0) {
        const fallback = asStringArray(correctAnswer);
        return fallback.length ? fallback.join(" / ") : "—";
      }
      return groups
        .map((group, i) => `Blank ${i + 1}: ${group.length ? group.join(" / ") : "—"}`)
        .join("\n");
    }
    case "TRUE_FALSE":
      if (correctAnswer === true || correctAnswer === "true") return "True";
      if (correctAnswer === false || correctAnswer === "false") return "False";
      return "—";
    case "SHORT_ANSWER": {
      const keywords = asStringArray(correctAnswer);
      return keywords.length ? keywords.join(", ") : "Marked manually by instructor";
    }
    case "DESCRIPTIVE":
      return "Marked manually by instructor";
    case "MATCHING": {
      const { left } = asMatchingOptions(options);
      if (left.length === 0) return "—";
      const correct = asNumberArray(correctAnswer);
      return matchingResponseText(options, correct, "—");
    }
    default:
      return "—";
  }
}

export function formatTimeTaken(startedAt: string, submittedAt: string | null): string {
  if (!submittedAt) return "—";
  const ms = new Date(submittedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}
