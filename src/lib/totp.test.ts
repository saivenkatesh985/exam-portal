import { beforeAll, describe, expect, it } from "vitest";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  findRecoveryCodeIndex,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpQrDataUrl,
  generateTotpSecret,
  generateTotpUri,
  hashRecoveryCode,
  parseRecoveryCodeHashes,
  verifyTotpCode,
} from "@/lib/totp";

beforeAll(() => {
  if (!process.env.TOTP_ENCRYPTION_KEY) {
    process.env.TOTP_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
  }
});

describe("TOTP security helpers", () => {
  it("encrypts and decrypts secrets with AES-256-GCM using a random IV", () => {
    const secret = generateTotpSecret();
    const enc1 = encryptTotpSecret(secret);
    const enc2 = encryptTotpSecret(secret);
    expect(enc1).not.toBe(enc2);
    expect(enc1).not.toContain(secret);
    expect(decryptTotpSecret(enc1)).toBe(secret);
    expect(decryptTotpSecret(enc2)).toBe(secret);
  });

  it("generates an MRDU otpauth URI and PNG QR data URL", async () => {
    const secret = generateTotpSecret();
    const uri = generateTotpUri("25EU05R0001", secret);
    expect(uri).toContain("otpauth://totp/MRDU%20Exam%20Portal:25EU05R0001");
    expect(uri).toContain(secret);
    const qr = await generateTotpQrDataUrl(uri);
    expect(qr.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("verifies current and ±1 step codes but rejects stale codes", () => {
    const secret = generateTotpSecret();
    const nowStep = Math.floor(Date.now() / 30000);
    const current = generateTotpCode(secret);
    expect(verifyTotpCode(secret, current).valid).toBe(true);

    const prev = verifyTotpCode(secret, current, nowStep - 1);
    expect(prev.valid).toBe(true);
    expect(prev.timeStep).toBe(nowStep);

    const replayed = verifyTotpCode(secret, current, nowStep);
    expect(replayed.valid).toBe(false);

    const futureStepCode = generateTotpCode(secret);
    expect(verifyTotpCode(secret, futureStepCode, nowStep + 1).valid).toBe(false);
    expect(verifyTotpCode(secret, "12345").valid).toBe(false);
  });

  it("generates one-time recovery codes stored as SHA-256 hashes", () => {
    const codes = generateRecoveryCodes(6);
    expect(codes).toHaveLength(6);
    expect(new Set(codes).size).toBe(6);
    const hashes = JSON.stringify(codes.map(hashRecoveryCode));
    expect(hashes).not.toContain(codes[0]);
    expect(parseRecoveryCodeHashes(hashes)).toHaveLength(6);
    expect(findRecoveryCodeIndex(parseRecoveryCodeHashes(hashes), codes[3].toLowerCase())).toBe(3);
    const remaining = parseRecoveryCodeHashes(hashes).filter((_, i) => i !== 3);
    expect(findRecoveryCodeIndex(remaining, codes[3])).toBe(-1);
    expect(findRecoveryCodeIndex(remaining, codes[0])).toBe(0);
  });
});
