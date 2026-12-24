import type { MarkRow } from "@/lib/analytics";

export type { MarkRow };

export interface ClassOption {
  id: string;
  name: string;
  code: string;
}

export interface UserEnrollment {
  roleInClass: string;
  classGroup: ClassOption;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  adminLevel?: string | null;
  studentClass?: string | null;
  branch?: string | null;
  employeeId?: string | null;
  facultyId?: string | null;
  section?: string | null;
  year?: string | null;
  semester?: string | null;
  rollNo?: string | null;
  mustChangePassword?: boolean;
  isActive: boolean;
  createdAt: string;
  enrollments: UserEnrollment[];
}

export interface UsersResponse {
  users: UserRow[];
  classes: ClassOption[];
}

export interface ClassMember {
  id: string;
  roleInClass: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    isActive: boolean;
  };
}

export interface ClassRow {
  id: string;
  name: string;
  code: string;
  description: string | null;
  createdAt: string;
  enrollments: ClassMember[];
  _count: { exams: number };
}

export interface ExamRow {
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
  isPublished: boolean;
  resultsPublished: boolean;
  resultReleaseMode: string;
  timingMode?: "DURATION" | "WINDOW" | "BOTH" | string;
  maxAttempts?: number | null;
  attemptScorePolicy?: "LATEST" | "HIGHEST" | "FIRST" | string;
  isLocked: boolean;
  createdBy: { id: string; name: string; email: string };
  classGroup: ClassOption | null;
  _count: { questions: number; attempts: number };
}

export interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  details: unknown;
  createdAt: string;
  actor: { id: string; name: string; email: string; role: string };
}

export interface AdminAnalytics {
  kpis: {
    totalStudents: number;
    totalFaculty: number;
    totalExams: number;
    liveExamsNow: number;
    overallPassRate: number;
    pendingManualReviews: number;
  };
  subjectAverages: Array<{ subject: string; average: number; count: number }>;
  passFail: Array<{ name: string; value: number }>;
  gradeDistribution: Array<{ grade: string; count: number }>;
  participationTrends: Array<{ month: string; attempts: number }>;
  classComparison: Array<{ className: string; average: number; passRate: number; attempts: number }>;
  recentMarks: MarkRow[];
}

export interface ImportCsvRow {
  name: string;
  email: string;
  password?: string;
  role?: string;
  classCode?: string;
  studentClass?: string;
  section?: string;
  year?: string;
  semester?: string;
  rollNo?: string;
}

export interface ImportResult {
  imported: number;
  failed: number;
  errors: Array<{ row: number; email: string; error: string }>;
  previewOnly?: boolean;
}

export interface AttemptDetail {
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
    resultsPublished: boolean;
  };
  breakdown: Array<{
    answerId: string;
    questionId: string;
    orderIndex: number;
    type: string;
    prompt: string;
    options: unknown;
    marks: number;
    correctAnswer: unknown;
    acceptedBlanks: unknown;
    explanation: string | null;
    responseData: unknown;
    marksAwarded: number;
    isCorrect: boolean | null;
    isManuallyGraded: boolean;
    teacherFeedback: string | null;
  }>;
}

/** Minimal RFC-4180-style CSV parser supporting quoted fields, escaped quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

export const CSV_TEMPLATE = [
  "name,email,password,role,classCode,studentClass,year,semester,section,rollNo",
  "Student Name,25eu05r0001@mrdu.edu.in,MRDU@Temp123,STUDENT,CSE-A,CSE,II Year,Semester 3,A,25EU05R0001",
  "Faculty Name,faculty@mrdu.edu.in,,FACULTY,CSE-A,,,,,",
].join("\n");

export function buildQuery(params: Record<string, string | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") sp.set(key, value);
  }
  const query = sp.toString();
  return query ? `?${query}` : "";
}

export function describeJson(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
