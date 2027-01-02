import { normalizeOptionKeys } from "@/lib/marks-schema";
import type { Difficulty, QuestionType, ResultReleaseMode } from "@/lib/validation";

export interface FacultyQuestion {
  id: string;
  examId: string;
  type: QuestionType | string;
  prompt: string;
  imageUrl?: string | null;
  options: unknown;
  correctAnswer: unknown;
  acceptedBlanks: unknown;
  partialCredit: boolean;
  marks: number;
  negativeMarks: number;
  difficulty: Difficulty | string;
  explanation?: string | null;
  orderIndex: number;
}

export interface FacultyExam {
  id: string;
  title: string;
  subject: string;
  description: string | null;
  instructions: string | null;
  createdById: string;
  classId: string | null;
  durationMinutes: number;
  totalMarks: number;
  passMarks: number;
  negativeMarkingEnabled: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  startTime: string;
  endTime: string;
  createdAt?: string;
  updatedAt?: string;
  isPublished: boolean;
  resultsPublished: boolean;
  resultReleaseMode: ResultReleaseMode | string;
  restrictToGrantedStudents?: boolean;
  timingMode?: "DURATION" | "WINDOW" | "BOTH" | string;
  maxAttempts?: number | null;
  attemptScorePolicy?: "LATEST" | "HIGHEST" | "FIRST" | string;
  accessKey?: string | null;
  accessKeyIssuedAt?: string | null;
  isEnabled?: boolean;
  autoSubmitOnViolation?: boolean;
  maxViolations?: number;
  enableViolationScoring?: boolean;
  violationPenaltyPoints?: number;
  isLocked: boolean;
  createdBy?: { id: string; name: string; email: string };
  classGroup?: { id: string; name: string; code: string } | null;
  _count?: { questions: number; attempts: number };
  questions?: FacultyQuestion[];
}

export interface QuestionBankItem {
  id: string;
  ownerId: string;
  subject: string;
  topic: string;
  difficulty: Difficulty | string;
  type: QuestionType | string;
  prompt: string;
  imageUrl?: string | null;
  options: unknown;
  correctAnswer: unknown;
  acceptedBlanks: unknown;
  partialCredit: boolean;
  marks: number;
  negativeMarks: number;
  explanation?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionBankListResponse {
  items: QuestionBankItem[];
  facets: { subjects: string[]; topics: string[] };
}

export interface BulkImportCommitResult {
  importedCount: number;
  skippedCount: number;
  duplicateCount: number;
  errors: Array<{ row: number; error: string }>;
}

export interface FacultyClass {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  enrollments: Array<{ user: { id: string; name: string; email?: string; role: string } }>;
}

export interface FacultyMarkRow {
  attemptId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentClass?: string | null;
  section?: string | null;
  year?: string | null;
  semester?: string | null;
  rollNo?: string | null;
  classId: string | null;
  className: string;
  examId: string;
  examTitle: string;
  subject: string;
  totalMarks: number;
  score: number;
  percentage: number;
  isPassed: boolean;
  status: string;
  submittedAt: string | null;
  startedAt: string;
  timeTakenMinutes: number;
  tabSwitchCount: number;
}

export interface FacultyAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  responseData: unknown;
  isCorrect: boolean | null;
  marksAwarded: number;
  isManuallyGraded: boolean;
  teacherFeedback: string | null;
  markedForReview: boolean;
  question: FacultyQuestion;
}

export interface StudentMeta {
  id: string;
  name: string;
  email: string;
  studentClass?: string | null;
  section?: string | null;
  year?: string | null;
  semester?: string | null;
  rollNo?: string | null;
}

export interface FacultyAttempt {
  id: string;
  examId: string;
  studentId: string;
  startedAt: string;
  submittedAt: string | null;
  status: string;
  totalScore: number;
  isPassed: boolean;
  tabSwitchCount: number;
  attemptNumber?: number;
  extraMinutes?: number;
  extraTimeNote?: string | null;
  student: StudentMeta;
  answers: FacultyAnswer[];
}

export interface AttemptResponseItem {
  answerId: string | null;
  questionId: string;
  orderIndex: number;
  type: QuestionType | string;
  prompt: string;
  imageUrl: string | null;
  options: unknown;
  correctAnswer: unknown;
  correctOptions?: unknown;
  marksSchema?: unknown;
  schemaRule?: string | null;
  selectedOptions?: string[] | null;
  expectedOptions?: string[] | null;
  acceptedBlanks: unknown;
  partialCredit: boolean;
  marks: number;
  negativeMarks: number;
  difficulty: Difficulty | string;
  explanation: string | null;
  responseData: unknown;
  marksAwarded: number;
  isCorrect: boolean | null;
  isManuallyGraded: boolean;
  needsManualReview: boolean;
  teacherFeedback: string | null;
  markedForReview: boolean;
}

export interface ExamAttemptResponseSheet {
  student: StudentMeta;
  attempt: {
    id: string;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    totalScore: number;
    isPassed: boolean;
    tabSwitchCount: number;
  };
  exam: {
    id: string;
    title: string;
    subject: string;
    totalMarks: number;
    passMarks: number;
    durationMinutes: number;
    negativeMarkingEnabled: boolean;
    resultsPublished: boolean;
  };
  questions: AttemptResponseItem[];
}

export interface ExamAnalytics {
  exam: {
    id: string;
    title: string;
    subject: string;
    totalMarks: number;
    passMarks: number;
    resultsPublished: boolean;
    isPublished: boolean;
    isLocked: boolean;
  };
  summary: {
    highest: number;
    lowest: number;
    mean: number;
    median: number;
    averageTimeMinutes: number;
    count: number;
    passRate: number;
    passed: number;
    failed: number;
  };
  histogram: Array<{ range: string; count: number }>;
  gradeDistribution: Array<{ grade: string; count: number }>;
  questionAccuracy: Array<{
    questionId: string;
    orderIndex: number;
    prompt: string;
    type: string;
    marks: number;
    attemptedCount: number;
    correctCount: number;
    totalAwarded: number;
    responseCount: number;
    accuracy: number;
    averageMarks: number;
  }>;
  hardestQuestions: Array<{
    questionId: string;
    orderIndex: number;
    prompt: string;
    type: string;
    marks: number;
    attemptedCount: number;
    correctCount: number;
    totalAwarded: number;
    responseCount: number;
    accuracy: number;
    averageMarks: number;
  }>;
  leaderboard: Array<FacultyMarkRow & { rank: number }>;
}

export interface FacultyAnalyticsKpis {
  myExams: number;
  liveExamsNow: number;
  pendingManualReviews: number;
  students: number;
  passRate: number;
  gradedSubmissions: number;
}

/** Helpers for interpreting the JSON fields stored on Question/Answer. */
export function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export function asNumberArray(value: unknown): number[] {
  return Array.isArray(value) ? value.map(Number).filter((n) => Number.isInteger(n) && n >= 0) : [];
}

export function asStringMatrix(value: unknown): string[][] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => asStringArray(entry));
}

export function asMatchingOptions(value: unknown): { left: string[]; right: string[] } {
  const obj = value as { left?: unknown; right?: unknown } | null | undefined;
  return { left: asStringArray(obj?.left), right: asStringArray(obj?.right) };
}

export function questionTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    MCQ_SINGLE: "Single Choice",
    MCQ_MULTI: "Multiple Choice",
    MCQ_MULTIPLE: "Multiple Choice (Select All)",
    FILL_BLANK: "Fill in the Blank",
    TRUE_FALSE: "True / False",
    SHORT_ANSWER: "Short Answer",
    DESCRIPTIVE: "Descriptive",
    MATCHING: "Matching",
  };
  return labels[type] ?? type;
}

/** Generates an easy-to-read 8-character uppercase exam access key. */
export function generateAccessKey(length = 8): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/** Formats student class / year / semester / section / rollNo into a compact summary. */
export function formatStudentMeta(
  student: Pick<StudentMeta, "studentClass" | "year" | "semester" | "section" | "rollNo">
): string {
  const parts: string[] = [];
  if (student.rollNo) parts.push(`Roll: ${student.rollNo}`);
  if (student.studentClass) parts.push(student.studentClass);
  if (student.year) parts.push(student.year);
  if (student.semester) parts.push(student.semester);
  if (student.section) parts.push(`Sec ${student.section}`);
  return parts.join(" · ");
}

/** Renders responseData in a readable form for grading and review (all 7 question types). */
export function formatResponse(question: Pick<FacultyQuestion, "type" | "options" | "prompt">, responseData: unknown): string {
  if (responseData === null || responseData === undefined || responseData === "") return "No response";
  switch (question.type) {
    case "MCQ_SINGLE": {
      const idx = Number(responseData);
      const opts = asStringArray(question.options);
      return Number.isInteger(idx) && idx >= 0 && opts[idx] !== undefined ? opts[idx] : "No response";
    }
    case "MCQ_MULTI": {
      const idxs = asNumberArray(responseData);
      const opts = asStringArray(question.options);
      const chosen = idxs.map((i) => opts[i]).filter((s): s is string => typeof s === "string");
      return chosen.length ? chosen.join(", ") : "No response";
    }
    case "MCQ_MULTIPLE": {
      const opts = asStringArray(question.options);
      const chosen = normalizeOptionKeys(responseData, question.options).map((k) => {
        const text = opts[k.charCodeAt(0) - 65];
        return text ? `${k}. ${text}` : k;
      });
      return chosen.length ? chosen.join(", ") : "No response";
    }
    case "TRUE_FALSE":
      if (responseData === true || responseData === "true" || responseData === "TRUE") return "True";
      if (responseData === false || responseData === "false" || responseData === "FALSE") return "False";
      return "No response";
    case "FILL_BLANK": {
      const vals = asStringArray(responseData);
      const blanks = Math.max((question.prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length, vals.length);
      if (blanks === 0) return vals.join(", ") || "No response";
      return Array.from({ length: blanks }, (_, i) => `Blank ${i + 1}: ${vals[i]?.trim() || "—"}`).join("\n");
    }
    case "MATCHING": {
      const { left, right } = asMatchingOptions(question.options);
      if (!left.length) return "No response";
      const raw = Array.isArray(responseData) ? responseData : [];
      const pairs = left.map((l, i) => {
        const chosen = Number(raw[i]);
        const match = Number.isInteger(chosen) && chosen >= 0 ? right[chosen] : undefined;
        return `${l} → ${match ?? "—"}`;
      });
      return pairs.join("\n");
    }
    case "SHORT_ANSWER":
    case "DESCRIPTIVE":
      return String(responseData).trim() || "No response";
    default:
      return typeof responseData === "string" ? responseData : JSON.stringify(responseData);
  }
}

/** Renders the expected/correct answer cleanly for all 7 question types. */
export function formatExpectedAnswer(
  question: Pick<FacultyQuestion, "type" | "options" | "correctAnswer" | "acceptedBlanks">
): string {
  switch (question.type) {
    case "MCQ_SINGLE": {
      const raw = question.correctAnswer;
      if (raw === null || raw === undefined || raw === "") return "—";
      const idx = Number(raw);
      const opts = asStringArray(question.options);
      return Number.isInteger(idx) && idx >= 0 && opts[idx] !== undefined ? opts[idx] : "—";
    }
    case "MCQ_MULTI": {
      const idxs = asNumberArray(question.correctAnswer);
      const opts = asStringArray(question.options);
      const chosen = idxs.map((i) => opts[i]).filter((s): s is string => typeof s === "string");
      return chosen.length ? chosen.join(", ") : "—";
    }
    case "MCQ_MULTIPLE": {
      const opts = asStringArray(question.options);
      const chosen = normalizeOptionKeys(question.correctAnswer, question.options).map((k) => {
        const text = opts[k.charCodeAt(0) - 65];
        return text ? `${k}. ${text}` : k;
      });
      return chosen.length ? chosen.join(", ") : "—";
    }
    case "TRUE_FALSE":
      if (question.correctAnswer === true || question.correctAnswer === "true") return "True";
      if (question.correctAnswer === false || question.correctAnswer === "false") return "False";
      return "—";
    case "FILL_BLANK": {
      const matrix = asStringMatrix(question.acceptedBlanks);
      if (matrix.length > 0) {
        return matrix
          .map((group, i) => `Blank ${i + 1}: ${group.length ? group.join(" / ") : "—"}`)
          .join("\n");
      }
      const fallback = asStringArray(question.correctAnswer);
      return fallback.length ? fallback.join(" / ") : "—";
    }
    case "MATCHING": {
      const { left, right } = asMatchingOptions(question.options);
      const raw = Array.isArray(question.correctAnswer) ? question.correctAnswer : [];
      if (!left.length) return "—";
      return left
        .map((l, i) => {
          const target = Number(raw[i]);
          const match = Number.isInteger(target) && target >= 0 ? right[target] : undefined;
          return `${l} → ${match ?? "—"}`;
        })
        .join("\n");
    }
    case "SHORT_ANSWER": {
      const keywords = asStringArray(question.correctAnswer);
      return keywords.length ? `Keywords: ${keywords.join(", ")}` : "Graded manually by faculty";
    }
    case "DESCRIPTIVE":
      return "Graded manually by faculty";
    default:
      return question.correctAnswer ? JSON.stringify(question.correctAnswer) : "—";
  }
}
