import { z } from "zod";
import { round2 } from "@/lib/utils";

export const PARTIAL_CREDIT_MODES = ["NONE", "PROPORTIONAL", "ALL_OR_NOTHING_ON_WRONG"] as const;
export type PartialCreditMode = (typeof PARTIAL_CREDIT_MODES)[number];

/** Opt-in FULL_MARKS_SCHEMA for MCQ_MULTIPLE questions/exam sections. */
export const fullMarksSchemaConfig = z.object({
  schemaType: z.literal("FULL_MARKS_SCHEMA").default("FULL_MARKS_SCHEMA"),
  marksPerQuestion: z.coerce.number().positive(),
  partialCreditEnabled: z.boolean().default(false),
  partialCreditMode: z.enum(PARTIAL_CREDIT_MODES).default("NONE"),
  negativeMarkingEnabled: z.boolean().default(false),
  negativeMarksPerWrong: z.coerce.number().min(0).default(0),
  clampToZero: z.boolean().default(true),
});

export type FullMarksConfig = z.infer<typeof fullMarksSchemaConfig>;

/** Option letters for A–D / extensible options arrays or keyed objects. */
export function optionKeysFromOptions(options: unknown): string[] {
  if (Array.isArray(options)) {
    return options.map((_, i) => String.fromCharCode(65 + i));
  }
  if (options && typeof options === "object") {
    return Object.keys(options)
      .map((k) => k.trim().toUpperCase())
      .filter((k) => /^[A-Z]$/.test(k))
      .sort();
  }
  return [];
}

function optionTextIndex(options: unknown, token: string): number {
  const list = Array.isArray(options)
    ? options
    : options && typeof options === "object"
      ? Object.values(options)
      : [];
  return list.findIndex((v) => String(v ?? "").trim().toLowerCase() === token.toLowerCase());
}

/**
 * Normalizes student selections or answer keys into sorted unique option letters.
 * Trims, uppercases, deduplicates, and splits on `|`, `,`, `;`, or whitespace.
 * Accepts letters (A, B, C...), numbers (1-based in imports, 0-based numeric arrays),
 * or exact option text.
 */
export function normalizeOptionKeys(raw: unknown, options?: unknown): string[] {
  if (raw === null || raw === undefined || raw === "") return [];
  const tokens: Array<{ value: string; numericItem: boolean }> = Array.isArray(raw)
    ? raw.flatMap((item) =>
        typeof item === "number"
          ? [{ value: String(item), numericItem: true as boolean }]
          : String(item ?? "")
              .split(/[|,;\s]+/)
              .map((v) => ({ value: v, numericItem: false as boolean }))
      )
    : String(raw)
        .split(/[|,;\s]+/)
        .map((v) => ({ value: v, numericItem: false as boolean }));

  const hasZero = tokens.some((t) => t.numericItem && Number(t.value) === 0);
  const keys = new Set<string>();
  for (const token of tokens) {
    const s = token.value.trim().toUpperCase().replace(/^[\(\[]+|[\)\]]+$/g, "");
    if (!s) continue;
    if (/^[A-Z]$/.test(s)) {
      keys.add(s);
      continue;
    }
    if (/^\d+$/.test(s)) {
      const n = Number(s);
      const key = token.numericItem || hasZero ? (n >= 0 && n < 26 ? String.fromCharCode(65 + n) : null) : (n >= 1 && n <= 26 ? String.fromCharCode(64 + n) : null);
      if (key) keys.add(key);
      continue;
    }
    const idx = optionTextIndex(options, s);
    if (idx >= 0) keys.add(String.fromCharCode(65 + idx));
  }
  return Array.from(keys).sort();
}

/** Resolves FULL_MARKS_SCHEMA with question-level overrides taking precedence over exam defaults. */
export function resolveFullMarksSchema(
  question: { marks?: number; marksSchema?: unknown },
  exam?: { marksSchema?: unknown } | null
): FullMarksConfig {
  const source =
    (question.marksSchema && typeof question.marksSchema === "object" ? question.marksSchema : null) ??
    (exam?.marksSchema && typeof exam.marksSchema === "object" ? exam.marksSchema : null) ??
    {};
  const parsed = fullMarksSchemaConfig.safeParse({
    ...(source as Record<string, unknown>),
    marksPerQuestion: (source as Record<string, unknown>).marksPerQuestion ?? question.marks ?? 1,
  });
  if (parsed.success) return parsed.data;
  return fullMarksSchemaConfig.parse({ marksPerQuestion: question.marks || 1 });
}

export function describeMarksSchema(config: FullMarksConfig): string {
  const parts = [`FULL_MARKS_SCHEMA: ${round2(config.marksPerQuestion)} marks`];
  if (!config.partialCreditEnabled || config.partialCreditMode === "NONE") parts.push("exact match only");
  else parts.push(config.partialCreditMode === "PROPORTIONAL" ? "proportional partial credit" : "all-or-nothing on wrong");
  if (config.negativeMarkingEnabled) parts.push(`−${round2(config.negativeMarksPerWrong)}/wrong`);
  if (config.clampToZero) parts.push("clamped to 0");
  return parts.join(" · ");
}
