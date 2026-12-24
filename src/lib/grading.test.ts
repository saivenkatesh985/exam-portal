import { describe, expect, it } from "vitest";
import { blankPlaceholders, computeTotalScore, gradeQuestion, isManualReviewQuestion, type GradeableQuestion } from "@/lib/grading";

const q = (overrides: Partial<GradeableQuestion> & { type: string }): GradeableQuestion => ({
  marks: 4,
  negativeMarks: 1,
  partialCredit: false,
  ...overrides,
});

describe("gradeQuestion — all 7 question types", () => {
  it("MCQ_SINGLE: awards full marks, penalizes wrong answers, ignores blanks", () => {
    const question = q({ type: "MCQ_SINGLE", options: ["A", "B", "C"], correctAnswer: 1 });
    expect(gradeQuestion(question, 1)).toEqual({ marksAwarded: 4, isCorrect: true, needsManualReview: false });
    expect(gradeQuestion(question, 0, true)).toEqual({ marksAwarded: -1, isCorrect: false, needsManualReview: false });
    expect(gradeQuestion(question, 0, false)).toEqual({ marksAwarded: 0, isCorrect: false, needsManualReview: false });
    expect(gradeQuestion(question, null, true).marksAwarded).toBe(0);
  });

  it("MCQ_MULTI: all-or-nothing scoring with negative marking", () => {
    const question = q({ type: "MCQ_MULTI", options: ["1", "2", "3", "4"], correctAnswer: [0, 2], partialCredit: false });
    expect(gradeQuestion(question, [2, 0])).toEqual({ marksAwarded: 4, isCorrect: true, needsManualReview: false });
    expect(gradeQuestion(question, [0], true)).toEqual({ marksAwarded: -1, isCorrect: false, needsManualReview: false });
    expect(gradeQuestion(question, [0, 1, 2], true).marksAwarded).toBe(-1);
  });

  it("MCQ_MULTI: partial credit deducts wrong selections and floors at 0", () => {
    const question = q({ type: "MCQ_MULTI", correctAnswer: [0, 1, 2], partialCredit: true, marks: 6, negativeMarks: 0 });
    // 2 of 3 correct, 0 wrong => 4; 2 correct + 2 wrong => 4 - 4 = 0 (floored)
    expect(gradeQuestion(question, [0, 1]).marksAwarded).toBe(4);
    expect(gradeQuestion(question, [0, 1, 3, 4]).marksAwarded).toBe(0);
    expect(gradeQuestion(question, [0, 1, 2]).isCorrect).toBe(true);
  });

  it("FILL_BLANK: matches synonyms case-insensitively with whitespace trimming and proportional credit", () => {
    expect(blankPlaceholders("Symbol: {{blank}}, formula: {{blank}}")).toBe(2);
    const question = q({
      type: "FILL_BLANK",
      prompt: "The symbol is {{blank}} and formula is {{blank}}",
      acceptedBlanks: [["Au", "gold"], ["H2O", "water"]],
      marks: 4,
    });
    expect(gradeQuestion(question, ["  au  ", "H2O "])).toEqual({ marksAwarded: 4, isCorrect: true, needsManualReview: false });
    expect(gradeQuestion(question, ["GOLD", "CO2"]).marksAwarded).toBe(2);
    expect(gradeQuestion(question, ["iron", "CO2"], true).marksAwarded).toBe(-1);
  });

  it("TRUE_FALSE: auto-grades boolean values and applies negative marking", () => {
    const question = q({ type: "TRUE_FALSE", correctAnswer: false, marks: 2, negativeMarks: 0.5 });
    expect(gradeQuestion(question, false).marksAwarded).toBe(2);
    expect(gradeQuestion(question, "false").isCorrect).toBe(true);
    expect(gradeQuestion(question, true, true).marksAwarded).toBe(-0.5);
  });

  it("SHORT_ANSWER: keyword auto-grading with partial credit and manual override fallback", () => {
    const auto = q({ type: "SHORT_ANSWER", correctAnswer: ["oxygen", "respiration"], marks: 4 });
    expect(gradeQuestion(auto, "Oxygen is used in respiration.")).toEqual({ marksAwarded: 4, isCorrect: true, needsManualReview: false });
    expect(gradeQuestion(auto, "Only oxygen").marksAwarded).toBe(2);
    const manual = q({ type: "SHORT_ANSWER", correctAnswer: [] });
    expect(isManualReviewQuestion(manual)).toBe(true);
    expect(gradeQuestion(manual, "A detailed answer")).toEqual({ marksAwarded: 0, isCorrect: null, needsManualReview: true });
  });

  it("DESCRIPTIVE: always requires manual review", () => {
    const question = q({ type: "DESCRIPTIVE", marks: 10 });
    expect(isManualReviewQuestion(question)).toBe(true);
    expect(gradeQuestion(question, "Long essay")).toEqual({ marksAwarded: 0, isCorrect: null, needsManualReview: true });
  });

  it("MATCHING: awards proportional credit per correct pair", () => {
    const question = q({
      type: "MATCHING",
      options: { left: ["A", "B", "C"], right: ["1", "2", "3"] },
      correctAnswer: [2, 0, 1],
      marks: 6,
    });
    expect(gradeQuestion(question, [2, 0, 1])).toEqual({ marksAwarded: 6, isCorrect: true, needsManualReview: false });
    expect(gradeQuestion(question, [2, 1, 1]).marksAwarded).toBe(4);
    expect(gradeQuestion(question, [0, 1, 2], true).marksAwarded).toBe(-1);
  });

  it("negative marking uses explicit question negativeMarks or 25% default, rounded to 2 decimals", () => {
    const question = { ...q({ type: "MCQ_SINGLE", correctAnswer: 0, marks: 3.33, negativeMarks: 0 }), negativeMarks: 0 };
    expect(gradeQuestion(question, 1, true).marksAwarded).toBe(-0.83);
    const explicit = q({ type: "MCQ_SINGLE", correctAnswer: 0, negativeMarks: 0.33 });
    expect(gradeQuestion(explicit, 1, true).marksAwarded).toBe(-0.33);
  });

  it("computeTotalScore sums and rounds to 2 decimals, clamped at zero", () => {
    expect(computeTotalScore([{ marksAwarded: 1.111 }, { marksAwarded: 2.222 }, { marksAwarded: 0.333 }])).toBe(3.67);
    expect(computeTotalScore([{ marksAwarded: -1 }, { marksAwarded: 0.25 }])).toBe(0);
  });
});
