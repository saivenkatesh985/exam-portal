import { describe, expect, it } from "vitest";
import {
  buildTemplateCsv,
  buildTemplateXlsx,
  detectDuplicates,
  normalizePrompt,
  parseBulkWorkbook,
  promptSimilarity,
} from "@/lib/bulk-questions";

describe("normalizePrompt & promptSimilarity", () => {
  it("normalizes HTML, blanks, quotes, dashes, punctuation and whitespace", () => {
    expect(normalizePrompt("<b>  What is the SI unit of\u00a0force?  </b>")).toBe("what is the si unit of force");
    expect(normalizePrompt("The symbol is {{blank}} — gold's mark")).toBe("the symbol is blank gold's mark");
  });

  it("detects exact and near duplicates at >= 0.85 similarity", () => {
    expect(promptSimilarity("What is the capital of France?", "what is the capital of france")).toBe(1);
    expect(promptSimilarity("Which planet is known as the Red Planet?", "Which planet is known as the Red Planet today?")).toBeGreaterThanOrEqual(0.85);
    expect(promptSimilarity("What is the SI unit of force?", "Describe Newton's third law of motion.")).toBeLessThan(0.85);
  });
});

describe("parseBulkWorkbook & duplicate detection", () => {
  it("parses the CSV template across all question types", () => {
    const parsed = parseBulkWorkbook(buildTemplateCsv());
    expect(parsed.length).toBeGreaterThanOrEqual(6);
    expect(parsed.every((r) => r.errors.length === 0)).toBe(true);
    expect(parsed.find((r) => r.type === "MCQ_SINGLE")?.correctAnswer).toBe(1);
    expect(parsed.find((r) => r.type === "MCQ_MULTI")?.correctAnswer).toEqual([0, 1, 3]);
    expect(parsed.find((r) => r.type === "TRUE_FALSE")?.correctAnswer).toBe(true);
    expect(parsed.find((r) => r.type === "FILL_BLANK")?.acceptedBlanks).toEqual([["Au", "gold"], ["H2O", "water"]]);
  });

  it("parses XLSX template", () => {
    expect(parseBulkWorkbook(buildTemplateXlsx()).length).toBeGreaterThanOrEqual(6);
  });

  it("handles 55 rows with malformed rows and intra-file / DB near-duplicates", () => {
    const rows = Array.from({ length: 55 }, (_, i) => ({
      rowNumber: i + 2,
      type: "MCQ_SINGLE" as const,
      prompt: i === 54 ? "" : `What is ${i + 10} plus ${i + 1}?`,
      options: ["A", "B"],
      correctAnswer: "A",
      marks: 1,
      negativeMarks: 0,
      difficulty: "EASY" as const,
      warnings: [],
      errors: i === 54 ? ["Prompt is required"] : [],
    }));
    // Make row 10 a near-duplicate of row 2
    rows[9].prompt = "What is 10 plus 1 today?";
    const result = detectDuplicates(rows, [{ source: "Current Exam", prompt: "What is 999 plus 999?" }]);
    expect(result.counters.total).toBe(55);
    expect(result.counters.errors).toBe(1);
    expect(result.counters.duplicates).toBeGreaterThanOrEqual(1);
    const near = result.previews[9].duplicate;
    expect(near?.source).toBe("Row 2");
    expect(near?.similarity).toBeGreaterThanOrEqual(0.85);
  });
});
