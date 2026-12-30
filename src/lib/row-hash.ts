/** Deterministic 8-char integrity fingerprint (pure JS so client and server agree). */
export function shortIntegrityHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 8);
}

export function rowIntegrityHash(row: {
  examId: string;
  attemptId: string;
  rollNo?: string | null;
  originalScore?: number | null;
  score: number;
}): string {
  return shortIntegrityHash(
    `${row.examId}|${row.attemptId}|${row.rollNo ?? ""}|${row.originalScore ?? row.score}`
  );
}
