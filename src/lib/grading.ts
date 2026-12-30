import { round2 } from "@/lib/utils";
import { gradeMcqMultiple } from "@/services/grading.service";
import type { QuestionType } from "@/lib/validation";

export interface GradeableQuestion {
  type: string;
  prompt?: string;
  options?: unknown;
  correctAnswer?: unknown;
  correctOptions?: unknown;
  marksSchema?: unknown;
  acceptedBlanks?: unknown;
  partialCredit?: boolean;
  marks: number;
  negativeMarks: number;
}

export interface GradeResult {
  marksAwarded: number;
  isCorrect: boolean | null;
  /** True when a human teacher must grade before the attempt can be finalized. */
  needsManualReview: boolean;
}

export interface MatchingOptions {
  left: string[];
  right: string[];
}

export function roundScore(value: number): number {
  return round2(value);
}

export function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.,!?;:"']+$/g, "");
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map(Number).filter((n) => Number.isInteger(n) && n >= 0);
}

function asIndex(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function blankPlaceholders(prompt: string): number {
  return (prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length;
}

export function getNegativePenalty(question: GradeableQuestion, negativeMarkingEnabled: boolean): number {
  if (!negativeMarkingEnabled) return 0;
  return question.negativeMarks > 0 ? question.negativeMarks : round2(question.marks * 0.25);
}

/**
 * Whether this question requires a teacher's manual grade before an attempt is GRADED.
 * DESCRIPTIVE always requires manual grading; SHORT_ANSWER requires manual grading when
 * no auto-grading keywords are configured.
 */
export function isManualReviewQuestion(question: GradeableQuestion): boolean {
  if (question.type === "DESCRIPTIVE") return true;
  if (question.type === "SHORT_ANSWER") return asStringArray(question.correctAnswer).length === 0;
  return false;
}

/** Questions displayed in the faculty grading queue (short answers & essays). */
export function isGradingQueueQuestion(question: { type: string }): boolean {
  return question.type === "SHORT_ANSWER" || question.type === "DESCRIPTIVE";
}

/**
 * Pure auto-grader supporting all 7 question types.
 * Returns round2 marks (negative marking may produce a negative deduction, never above question.marks) and an
 * isCorrect flag (null when a manual grade is required).
 */
export function gradeQuestion(
  question: GradeableQuestion,
  responseData: unknown,
  negativeMarkingEnabled = false,
  examContext?: { marksSchema?: unknown; negativeMarkingEnabled?: boolean } | null
): GradeResult {
  const marks = round2(Math.max(0, Number(question.marks) || 0));
  const penaltyValue = getNegativePenalty(question, negativeMarkingEnabled);
  const penalty = penaltyValue > 0 ? -penaltyValue : 0;

  if (isManualReviewQuestion(question)) {
    return { marksAwarded: 0, isCorrect: null, needsManualReview: true };
  }

  switch (question.type as QuestionType) {
    case "MCQ_SINGLE": {
      const selected = asIndex(responseData);
      const correct = asIndex(question.correctAnswer);
      if (selected === null) return { marksAwarded: 0, isCorrect: false, needsManualReview: false };
      if (correct !== null && selected === correct) {
        return { marksAwarded: marks, isCorrect: true, needsManualReview: false };
      }
      return { marksAwarded: penalty, isCorrect: false, needsManualReview: false };
    }

    case "MCQ_MULTIPLE": {
      return gradeMcqMultiple(question, responseData, { exam: examContext });
    }

    case "MCQ_MULTI": {
      const selected = new Set(asNumberArray(responseData));
      const correct = new Set(asNumberArray(question.correctAnswer));
      if (selected.size === 0 || correct.size === 0) {
        return { marksAwarded: 0, isCorrect: false, needsManualReview: false };
      }
      let correctCount = 0;
      let wrongCount = 0;
      for (const s of selected) {
        if (correct.has(s)) correctCount++;
        else wrongCount++;
      }

      if (!question.partialCredit) {
        const exact = correctCount === correct.size && wrongCount === 0;
        return {
          marksAwarded: exact ? marks : penalty,
          isCorrect: exact,
          needsManualReview: false,
        };
      }

      const perCorrect = marks / correct.size;
      const perWrong = question.negativeMarks > 0 ? question.negativeMarks : perCorrect;
      const raw = correctCount * perCorrect - wrongCount * perWrong;
      const awarded = round2(Math.min(marks, Math.max(0, raw)));
      return {
        marksAwarded: awarded,
        isCorrect: correctCount === correct.size && wrongCount === 0,
        needsManualReview: false,
      };
    }

    case "FILL_BLANK": {
      const responses = asStringArray(responseData);
      const accepted = Array.isArray(question.acceptedBlanks)
        ? (question.acceptedBlanks as unknown[]).map((entry) =>
            asStringArray(entry).map(normalizeText).filter(Boolean)
          )
        : [];
      const blankCount = Math.max(blankPlaceholders(String(question.prompt ?? "")), accepted.length, responses.length, 1);
      let matched = 0;
      for (let i = 0; i < accepted.length; i++) {
        const answer = normalizeText(responses[i]);
        if (answer && accepted[i].includes(answer)) matched++;
      }
      const perBlank = marks / blankCount;
      const awarded = round2(Math.min(marks, Math.max(0, matched * perBlank)));
      const allCorrect = accepted.length > 0 && matched === accepted.length;
      return {
        marksAwarded: allCorrect
          ? marks
          : awarded === 0
          ? penalty
          : awarded,
        isCorrect: allCorrect,
        needsManualReview: false,
      };
    }

    case "TRUE_FALSE": {
      if (responseData === null || responseData === undefined || responseData === "") {
        return { marksAwarded: 0, isCorrect: false, needsManualReview: false };
      }
      const answer = responseData === true || responseData === "true" || responseData === "TRUE";
      const correct = question.correctAnswer === true || question.correctAnswer === "true";
      return answer === correct
        ? { marksAwarded: marks, isCorrect: true, needsManualReview: false }
        : { marksAwarded: penalty, isCorrect: false, needsManualReview: false };
    }

    case "SHORT_ANSWER": {
      const text = normalizeText(responseData);
      const keywords = asStringArray(question.correctAnswer).map(normalizeText).filter(Boolean);
      if (!text) return { marksAwarded: 0, isCorrect: false, needsManualReview: false };
      const matched = keywords.filter((k) => text.includes(k)).length;
      const ratio = keywords.length ? matched / keywords.length : 0;
      return {
        marksAwarded: round2(Math.min(marks, Math.max(0, ratio * marks))),
        isCorrect: matched === keywords.length && keywords.length > 0,
        needsManualReview: false,
      };
    }

    case "DESCRIPTIVE": {
      return { marksAwarded: 0, isCorrect: null, needsManualReview: true };
    }

    case "MATCHING": {
      const opts = question.options as Partial<MatchingOptions> | null | undefined;
      const leftCount = Array.isArray(opts?.left) ? opts!.left!.length : asNumberArray(question.correctAnswer).length;
      const correct = asNumberArray(question.correctAnswer);
      const response = asNumberArray(responseData);
      if (leftCount === 0 || correct.length === 0 || response.length === 0) {
        return { marksAwarded: 0, isCorrect: false, needsManualReview: false };
      }
      let pairs = 0;
      for (let i = 0; i < Math.min(leftCount, correct.length); i++) {
        if (response[i] !== undefined && response[i] === correct[i]) pairs++;
      }
      const awarded = round2((pairs / leftCount) * marks);
      return {
        marksAwarded: pairs === leftCount ? marks : awarded === 0 ? penalty : awarded,
        isCorrect: pairs === leftCount,
        needsManualReview: false,
      };
    }

    default:
      return { marksAwarded: 0, isCorrect: false, needsManualReview: false };
  }
}

export function computeTotalScore(results: Array<{ marksAwarded: number }>): number {
  const sum = results.reduce((acc, r) => acc + (Number(r.marksAwarded) || 0), 0);
  return round2(Math.max(0, sum));
}
