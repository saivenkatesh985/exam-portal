import { createHash, randomInt, timingSafeEqual } from "node:crypto";

/** Cryptographically random 6-digit numeric code, padded with leading zeros. */
export function generateSixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashSixDigitCode(code: string): string {
  return createHash("sha256").update(code.trim()).digest("hex");
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function normalizeSixDigitCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const trimmed = code.trim();
  return /^\d{6}$/.test(trimmed) ? trimmed : null;
}
