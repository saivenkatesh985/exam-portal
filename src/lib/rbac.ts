import type { AuthUser } from "@/lib/auth";
import type { Role } from "@/lib/validation";

export const HOME_BY_ROLE: Record<Role, string> = {
  ADMIN: "/admin/dashboard",
  FACULTY: "/faculty/dashboard",
  STUDENT: "/student/dashboard",
};

export function hasRole(user: AuthUser | null, roles: Role[]): boolean {
  return !!user && roles.includes(user.role);
}

export function isAdmin(user: AuthUser | null): boolean {
  return user?.role === "ADMIN";
}

/** Faculty owns an exam if they created it or are an instructor of its class group. */
export function canManageExam(user: AuthUser | null, exam: { createdById: string; classId: string | null }, instructorClassIds: string[]): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (user.role !== "FACULTY") return false;
  if (exam.createdById === user.id) return true;
  return !!exam.classId && instructorClassIds.includes(exam.classId);
}

export function canViewExamAnalytics(user: AuthUser | null, exam: { createdById: string; classId: string | null }, instructorClassIds: string[]): boolean {
  return canManageExam(user, exam, instructorClassIds);
}

/** Strip sensitive fields from a question before sending to a student. */
export function sanitizeQuestionForStudent<T extends Record<string, unknown>>(question: T): Omit<T, "correctAnswer" | "acceptedBlanks" | "explanation"> {
  const { correctAnswer: _a, acceptedBlanks: _b, explanation: _c, ...safe } = question;
  void _a;
  void _b;
  void _c;
  return safe;
}
