import {
  describeMarksSchema,
  normalizeOptionKeys,
  resolveFullMarksSchema,
  type FullMarksConfig,
} from "@/lib/marks-schema";
import { round2 } from "@/lib/utils";
import type { GradeResult } from "@/lib/grading";

export interface McqMultipleGradeResult extends GradeResult {
  schemaRule: string;
  correctOptions: string[];
  selectedOptions: string[];
}

export interface McqMultipleQuestion {
  options?: unknown;
  correctAnswer?: unknown;
  correctOptions?: unknown;
  marks: number;
  negativeMarks?: number;
  partialCredit?: boolean;
  marksSchema?: unknown;
}

/**
 * Deterministic MCQ_MULTIPLE grader with FULL_MARKS_SCHEMA partial / negative marking.
 * Never mutates the question or attempt; returns report metadata alongside marks.
 */
export function gradeMcqMultiple(
  question: McqMultipleQuestion,
  responseData: unknown,
  context?: { exam?: { marksSchema?: unknown; negativeMarkingEnabled?: boolean } | null }
): McqMultipleGradeResult {
  const config: FullMarksConfig = resolveFullMarksSchema(question, context?.exam);
  const marks = round2(config.marksPerQuestion > 0 ? config.marksPerQuestion : question.marks || 0);
  const schemaRule = describeMarksSchema(config);
  const correctOptions = normalizeOptionKeys(
    question.correctOptions ?? question.correctAnswer,
    question.options
  );
  const selectedOptions = normalizeOptionKeys(responseData, question.options);

  const result = (marksAwarded: number, isCorrect: boolean): McqMultipleGradeResult => ({
    marksAwarded: round2(marksAwarded),
    isCorrect,
    needsManualReview: false,
    schemaRule,
    correctOptions,
    selectedOptions,
  });

  if (correctOptions.length === 0 || selectedOptions.length === 0) return result(0, false);

  const correctSet = new Set(correctOptions);
  const correctSelected = selectedOptions.filter((k) => correctSet.has(k)).length;
  const wrongCount = selectedOptions.length - correctSelected;
  const exact = correctSelected === correctOptions.length && wrongCount === 0;

  const negativePerWrong = config.negativeMarkingEnabled
    ? config.negativeMarksPerWrong > 0
      ? config.negativeMarksPerWrong
      : round2(question.negativeMarks ?? marks * 0.25)
    : 0;
  const penalty = negativePerWrong * wrongCount;

  let awarded: number;
  if (!config.partialCreditEnabled || config.partialCreditMode === "NONE") {
    awarded = exact ? marks : -penalty;
  } else if (config.partialCreditMode === "ALL_OR_NOTHING_ON_WRONG") {
    awarded = wrongCount > 0 ? -penalty : exact ? marks : 0;
  } else {
    // PROPORTIONAL
    awarded = (correctSelected / correctOptions.length) * marks - penalty;
  }

  if (config.clampToZero) {
    awarded = Math.min(marks, Math.max(0, awarded));
  } else {
    awarded = Math.min(marks, Math.max(-penalty, awarded));
  }
  return result(awarded, exact);
}
