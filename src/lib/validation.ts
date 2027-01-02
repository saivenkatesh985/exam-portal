import { z } from "zod";

export const ROLES = ["ADMIN", "FACULTY", "STUDENT"] as const;
export const QUESTION_TYPES = [
  "MCQ_SINGLE",
  "MCQ_MULTI",
  "MCQ_MULTIPLE",
  "FILL_BLANK",
  "TRUE_FALSE",
  "SHORT_ANSWER",
  "DESCRIPTIVE",
  "MATCHING",
] as const;
export const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;
export const RESULT_RELEASE_MODES = ["INSTANT", "MANUAL_PUBLISH"] as const;
export const ATTEMPT_STATUSES = ["IN_PROGRESS", "SUBMITTED", "GRADED"] as const;
export const TIMING_MODES = ["DURATION", "WINDOW", "BOTH"] as const;
export const ATTEMPT_SCORE_POLICIES = ["LATEST", "HIGHEST", "FIRST"] as const;

export type Role = (typeof ROLES)[number];
export type QuestionType = (typeof QUESTION_TYPES)[number];
export type Difficulty = (typeof DIFFICULTIES)[number];
export type ResultReleaseMode = (typeof RESULT_RELEASE_MODES)[number];
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];
export type TimingMode = (typeof TIMING_MODES)[number];
export type AttemptScorePolicy = (typeof ATTEMPT_SCORE_POLICIES)[number];

/** Accepts CO_ADMIN as an explicit input role (normalized to ADMIN + adminLevel=CO_ADMIN in services). */
export const roleSchema = z.enum([...ROLES, "CO_ADMIN"]);

const jsonValue: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValue),
    z.record(jsonValue),
  ])
);

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Email or username is required"),
  password: z.string().min(1, "Password is required"),
  remember: z.boolean().optional(),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1, "Password is required"),
  role: roleSchema,
  adminLevel: z.enum(["SUPER_ADMIN", "CO_ADMIN"]).optional().nullable(),
  adminTier: z.enum(["SUPER_ADMIN", "CO_ADMIN"]).optional().nullable(),
  adminAccessCode: z.string().trim().max(128).optional().nullable(),
  accessCode: z.string().trim().max(20).optional().nullable(),
  studentClass: z.string().trim().max(80).optional().nullable(),
  branch: z.string().trim().max(80).optional().nullable(),
  section: z.string().trim().max(40).optional().nullable(),
  year: z.string().trim().max(40).optional().nullable(),
  semester: z.string().trim().max(40).optional().nullable(),
  rollNo: z.string().trim().max(60).optional().nullable(),
  employeeId: z.string().trim().max(60).optional().nullable(),
  facultyId: z.string().trim().max(60).optional().nullable(),
  mustChangePassword: z.boolean().optional(),
  isActive: z.boolean().optional(),
  classIds: z.array(z.string()).optional(),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().toLowerCase().optional(),
  role: roleSchema.optional(),
  adminLevel: z.enum(["SUPER_ADMIN", "CO_ADMIN"]).optional().nullable(),
  adminTier: z.enum(["SUPER_ADMIN", "CO_ADMIN"]).optional().nullable(),
  adminAccessCode: z.string().trim().max(128).optional().nullable(),
  accessCode: z.string().trim().max(20).optional().nullable(),
  studentClass: z.string().trim().max(80).optional().nullable(),
  branch: z.string().trim().max(80).optional().nullable(),
  section: z.string().trim().max(40).optional().nullable(),
  year: z.string().trim().max(40).optional().nullable(),
  semester: z.string().trim().max(40).optional().nullable(),
  rollNo: z.string().trim().max(60).optional().nullable(),
  employeeId: z.string().trim().max(60).optional().nullable(),
  facultyId: z.string().trim().max(60).optional().nullable(),
  mustChangePassword: z.boolean().optional(),
  isActive: z.boolean().optional(),
  password: z.union([z.literal(""), z.string().min(1)]).optional().nullable(),
  classIds: z.array(z.string()).optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  studentClass: z.string().trim().max(80).optional().nullable(),
  section: z.string().trim().max(40).optional().nullable(),
  year: z.string().trim().max(40).optional().nullable(),
  semester: z.string().trim().max(40).optional().nullable(),
  rollNo: z.string().trim().max(60).optional().nullable(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: z.string().min(6, "New password must be at least 6 characters").max(128),
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const bulkTempPasswordSchema = z.object({
  group: z.enum(["STUDENT", "FACULTY", "CO_ADMIN"]),
  password: z.string().min(1, "Temporary password is required"),
  adminAccessCode: z.string().trim().min(1, "Admin Master Key is required").max(128),
});

export const importUsersSchema = z.object({
  preview: z.boolean().optional(),
  rows: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        email: z.string().trim().email().toLowerCase(),
        password: z.string().min(1).optional(),
        role: roleSchema.default("STUDENT"),
        classCode: z.string().trim().optional(),
        studentClass: z.string().trim().max(80).optional(),
        section: z.string().trim().max(40).optional(),
        year: z.string().trim().max(40).optional(),
        semester: z.string().trim().max(40).optional(),
        rollNo: z.string().trim().max(60).optional(),
      })
    )
    .min(1)
    .max(1000),
});

export const createClassSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40).toUpperCase(),
  description: z.string().trim().max(500).optional().nullable(),
  facultyIds: z.array(z.string()).optional(),
  studentIds: z.array(z.string()).optional(),
});

export const updateClassSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  code: z.string().trim().min(2).max(40).toUpperCase().optional(),
  description: z.string().trim().max(500).optional().nullable(),
  facultyIds: z.array(z.string()).optional(),
});

export const enrollSchema = z.object({
  userIds: z.array(z.string()).min(1),
  roleInClass: z.enum(["FACULTY", "STUDENT"]),
});

export const examBaseSchema = z.object({
    title: z.string().trim().min(3).max(200),
    subject: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000).optional().nullable(),
    instructions: z.string().trim().max(4000).optional().nullable(),
    classId: z.string().trim().optional().nullable(),
    durationMinutes: z.coerce.number().int().min(1).max(600),
    totalMarks: z.coerce.number().min(0).max(10000).optional(),
    passMarks: z.coerce.number().min(0).max(10000),
    negativeMarkingEnabled: z.boolean().default(false),
    shuffleQuestions: z.boolean().default(false),
    shuffleOptions: z.boolean().default(false),
    timingMode: z.enum(TIMING_MODES).default("BOTH"),
    maxAttempts: z.union([z.coerce.number().int().min(1).max(50), z.null()]).default(1),
    attemptScorePolicy: z.enum(ATTEMPT_SCORE_POLICIES).default("LATEST"),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
    isPublished: z.boolean().default(false),
    resultsPublished: z.boolean().default(false),
    resultReleaseMode: z.enum(RESULT_RELEASE_MODES).default("MANUAL_PUBLISH"),
    accessKey: z.string().trim().max(64).optional().nullable(),
    isEnabled: z.boolean().default(true),
    autoSubmitOnViolation: z.boolean().default(true),
    maxViolations: z.coerce.number().int().min(1).max(20).default(3),
    enableViolationScoring: z.boolean().default(false),
    violationPenaltyPoints: z.coerce.number().min(0).max(10000).default(0),
    restrictToGrantedStudents: z.boolean().default(false),
    isLocked: z.boolean().default(false),
});

export const examSchema = examBaseSchema.refine((data) => data.endTime > data.startTime, {
  message: "End time must be after start time",
  path: ["endTime"],
});

export const updateExamSchema = examBaseSchema.partial().refine(
  (data) => {
    if (data.startTime && data.endTime) return data.endTime > data.startTime;
    return true;
  },
  { message: "End time must be after start time", path: ["endTime"] }
);

export const questionSchema = z.object({
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().trim().min(1),
  imageUrl: z.string().trim().url().optional().nullable().or(z.literal("")),
  options: jsonValue.optional().nullable(),
  correctAnswer: jsonValue.optional().nullable(),
  correctOptions: jsonValue.optional().nullable(),
  marksSchema: jsonValue.optional().nullable(),
  acceptedBlanks: jsonValue.optional().nullable(),
  partialCredit: z.boolean().default(false),
  marks: z.coerce.number().positive().max(1000),
  negativeMarks: z.coerce.number().min(0).max(1000).default(0),
  difficulty: z.enum(DIFFICULTIES).default("MEDIUM"),
  explanation: z.string().trim().max(4000).optional().nullable(),
  orderIndex: z.coerce.number().int().min(0).optional(),
  saveToBank: z.boolean().optional(),
  bankSubject: z.string().trim().max(100).optional(),
  bankTopic: z.string().trim().max(120).optional(),
});

export const reorderQuestionsSchema = z.object({
  orderedIds: z.array(z.string()).min(1),
});

export const startAttemptSchema = z.object({
  accessKey: z.string().trim().max(64).optional().nullable(),
});

export const saveAnswerSchema = z.object({
  questionId: z.string().min(1),
  responseData: jsonValue.optional().nullable(),
  markedForReview: z.boolean().optional(),
  tabSwitchIncrement: z.coerce.number().int().min(0).max(50).optional(),
  fullscreenExitIncrement: z.coerce.number().int().min(0).max(50).optional(),
});

export const violationSchema = z.object({
  tabSwitchIncrement: z.coerce.number().int().min(0).max(50).default(0),
  fullscreenExitIncrement: z.coerce.number().int().min(0).max(50).default(0),
  extensionOrAiAlertIncrement: z.coerce.number().int().min(0).max(50).default(0),
  events: z
    .array(
      z.object({
        type: z.string().trim().min(1).max(60),
        reason: z.string().trim().min(1).max(300),
        timestamp: z.string().trim().min(1).max(60),
      })
    )
    .max(100)
    .default([]),
});

export const questionBankItemSchema = z.object({
  subject: z.string().trim().min(1).max(100),
  topic: z.string().trim().min(1).max(120).default("General"),
  difficulty: z.enum(DIFFICULTIES).default("MEDIUM"),
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().trim().min(1),
  imageUrl: z.string().trim().url().optional().nullable().or(z.literal("")),
  options: jsonValue.optional().nullable(),
  correctAnswer: jsonValue.optional().nullable(),
  correctOptions: jsonValue.optional().nullable(),
  marksSchema: jsonValue.optional().nullable(),
  acceptedBlanks: jsonValue.optional().nullable(),
  partialCredit: z.boolean().default(false),
  marks: z.coerce.number().positive().max(1000).default(1),
  negativeMarks: z.coerce.number().min(0).max(1000).default(0),
  explanation: z.string().trim().max(4000).optional().nullable(),
});

export const importFromBankSchema = z.object({
  itemIds: z.array(z.string().min(1)).min(1).max(200),
});

export const studentAccessUpdateSchema = z.object({
  studentIds: z.array(z.string().min(1)).min(1).max(200),
  action: z.enum(["grant_access", "revoke_access", "grant_bonus", "set_limit", "reset_access"]),
  attemptLimit: z.coerce.number().int().min(1).max(50).optional(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const coAdminCodeIssueSchema = z.object({
  coAdminId: z.string().min(1),
  targetUserId: z.string().min(1).optional().nullable(),
  ttlMinutes: z.coerce.number().int().min(1).max(60).default(15),
});

export const manualAttemptSchema = z.object({
  examId: z.string().min(1),
  rollNo: z.string().trim().min(1, "Student Roll No is required").max(60),
  action: z.enum(["grant_access", "revoke_access", "grant_bonus", "set_limit", "reset_access"]),
  attemptLimit: z.coerce.number().int().min(1).max(50).optional(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const bulkImportRowSchema = z.object({
  rowNumber: z.number().int().positive().optional(),
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().trim().max(4000), // empty prompts are reported as per-row errors, not rejected wholesale
  options: jsonValue.optional().nullable(),
  correctAnswer: jsonValue.optional().nullable(),
  correctOptions: jsonValue.optional().nullable(),
  marksSchema: jsonValue.optional().nullable(),
  acceptedBlanks: jsonValue.optional().nullable(),
  partialCredit: z.boolean().optional(),
  marks: z.coerce.number().min(0).max(1000).default(1),
  negativeMarks: z.coerce.number().min(0).max(1000).default(0),
  difficulty: z.enum(DIFFICULTIES).default("MEDIUM"),
  subject: z.string().trim().max(100).optional(),
  topic: z.string().trim().max(120).optional(),
  explanation: z.string().trim().max(4000).optional().nullable(),
  imageUrl: z.string().trim().max(1000).optional().nullable(),
  /** Per-row duplicate resolution: skip or force import. */
  decision: z.enum(["import", "skip"]).optional(),
});

export const bulkImportRequestSchema = z.object({
  rows: z.array(bulkImportRowSchema).min(1).max(500),
  mode: z.enum(["valid_only", "strict"]).default("valid_only"),
  duplicatePolicy: z.enum(["allow", "skip_duplicates", "reject_duplicates"]).default("skip_duplicates"),
  saveToBank: z.boolean().optional(),
});

export const manualGradeSchema = z.object({
  grades: z
    .array(
      z.object({
        answerId: z.string().min(1),
        marksAwarded: z.coerce.number().min(0).max(10000),
        teacherFeedback: z.string().trim().max(4000).optional().nullable(),
        isCorrect: z.boolean().optional().nullable(),
      })
    )
    .min(1),
  reason: z.string().trim().max(1000).optional().nullable(),
});

export const extraTimeSchema = z.object({
  minutes: z.coerce.number().int().min(1, "Minutes must be at least 1").max(240, "Maximum 240 minutes per grant"),
  note: z.string().trim().max(500).optional().nullable(),
});

export const grantAttemptSchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
});

export const REPORT_SORT_KEYS = ["rollNo", "studentName", "examTitle", "marks", "percentage", "submittedAt"] as const;
export const reportFiltersSchema = z.object({
  result: z.enum(["ALL", "PASS", "FAIL"]).optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(REPORT_SORT_KEYS).optional(),
  sortDir: z.enum(["asc", "desc"]).optional(),
});

export const exportQuerySchema = reportFiltersSchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"]),
  examId: z.string().optional(),
  classId: z.string().optional(),
  studentId: z.string().optional(),
  fields: z.string().max(1000).optional(),
  scoringMode: z.enum(["ORIGINAL", "ORIGINAL_MINUS_VIOLATIONS", "CUSTOM_OVERRIDE"]).default("ORIGINAL"),
});

export const totpSetupVerifySchema = z.object({
  secret: z.string().trim().min(16, "Invalid setup key").max(128),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your Authenticator App"),
});

export const totpResetSchema = z
  .object({
    identifier: z.string().trim().min(1, "Email or Roll No is required").max(160),
    code: z.string().trim().min(6, "Authenticator code or recovery code is required").max(64),
    newPassword: z.string().min(6, "New password must be at least 6 characters").max(128),
    confirmPassword: z.string().min(6, "Confirm your new password").max(128),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const attemptScoreUpdateSchema = z.object({
  facultyAdjustedScore: z.coerce.number().min(0, "Score cannot be negative"),
  violationDeduction: z.coerce.number().min(0, "Deduction cannot be negative"),
  reason: z.string().trim().min(1, "A reason is required").max(1000),
});

export const auditActionSchema = z.enum([
  "MARK_OVERRIDE",
  "RESULT_PUBLISH",
  "RESULT_UNPUBLISH",
  "EXAM_LOCK",
  "EXAM_UNLOCK",
  "EXAM_ENABLED",
  "EXAM_DISABLED",
  "USER_DEACTIVATE",
  "USER_REACTIVATE",
  "PASSWORD_RESET",
  "PASSWORD_CHANGE",
  "USER_IMPORT",
  "BULK_ENROLLMENT",
]);
