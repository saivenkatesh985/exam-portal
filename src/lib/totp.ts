import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { generateSecret, generateSync, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";
import { HttpError } from "@/lib/http";

/** SERVER ONLY — never import this module into a Client Component. */
export const TOTP_ISSUER = "MRDU Exam Portal";
const STEP_SECONDS = 30;

function encryptionKey(): Buffer {
  const key = process.env.TOTP_ENCRYPTION_KEY?.trim();
  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
    throw new HttpError(500, "Authenticator service is not configured. Contact your administrator.");
  }
  return Buffer.from(key, "hex");
}

/** AES-256-GCM encryption at rest for TOTP secrets. */
export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

export function decryptTotpSecret(encrypted: string): string {
  const parts = encrypted.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted TOTP secret format");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}

export function generateTotpSecret(): string {
  return generateSecret({ length: 20 });
}

export function generateTotpUri(label: string, secret: string): string {
  return generateURI({
    issuer: TOTP_ISSUER,
    label,
    secret,
    algorithm: "sha1",
    digits: 6,
    period: STEP_SECONDS,
  });
}

export async function generateTotpQrDataUrl(uri: string): Promise<string> {
  return QRCode.toDataURL(uri, {
    margin: 1,
    width: 220,
    errorCorrectionLevel: "M",
    color: { dark: "#13294B", light: "#FFFFFF" },
  });
}

export function currentTotpStep(): number {
  return Math.floor(Date.now() / (STEP_SECONDS * 1000));
}

/** Verifies a 6-digit TOTP within ±1 step and enforces replay protection via lastStep. */
export function verifyTotpCode(
  secret: string,
  token: string,
  lastStep?: number | null
): { valid: boolean; timeStep: number | null } {
  const code = token.trim();
  if (!/^\d{6}$/.test(code)) return { valid: false, timeStep: null };
  try {
    const result = verifySync({
      secret,
      token: code,
      epochTolerance: STEP_SECONDS,
      ...(lastStep != null ? { afterTimeStep: lastStep } : {}),
    });
    if (!result.valid || !("timeStep" in result) || typeof result.timeStep !== "number") {
      return { valid: false, timeStep: null };
    }
    return { valid: true, timeStep: result.timeStep };
  } catch {
    return { valid: false, timeStep: null };
  }
}

/** Generates the current code for a secret (used by server-side tests/diagnostics). */
export function generateTotpCode(secret: string): string {
  return generateSync({ secret, period: STEP_SECONDS, digits: 6 });
}

export function generateRecoveryCodes(count = 6): string[] {
  return Array.from({ length: count }, () => {
    const hex = randomBytes(4).toString("hex").toUpperCase();
    return `${hex.slice(0, 4)}-${hex.slice(4)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");
}

export function parseRecoveryCodeHashes(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && /^[0-9a-f]{64}$/i.test(v)) : [];
  } catch {
    return [];
  }
}

/** Constant-time lookup of a recovery code hash; returns its index or -1. */
export function findRecoveryCodeIndex(hashes: string[], code: string): number {
  const target = Buffer.from(hashRecoveryCode(code), "hex");
  return hashes.findIndex((hash) => {
    const candidate = Buffer.from(hash, "hex");
    return candidate.length === target.length && timingSafeEqual(candidate, target);
  });
}
