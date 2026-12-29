import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, verifySession, type Role } from "@/lib/jwt";

export { SESSION_COOKIE, signSession, verifySession } from "@/lib/jwt";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  adminLevel?: string | null;
  branch?: string | null;
  employeeId?: string | null;
  studentClass: string | null;
  section: string | null;
  year: string | null;
  semester: string | null;
  rollNo: string | null;
  mustChangePassword: boolean;
  isActive: boolean;
  totpEnabled: boolean;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function setSessionCookie(token: string, remember = true): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: remember ? 60 * 60 * 24 * 30 : 60 * 60 * 24,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/** Resolves the signed cookie into a live, active DB user. */
export async function getSessionUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = await verifySession(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      adminLevel: true,
      branch: true,
      employeeId: true,
      studentClass: true,
      section: true,
      year: true,
      semester: true,
      rollNo: true,
      mustChangePassword: true,
      isActive: true,
      totpEnabled: true,
    },
  });
  if (!user || !user.isActive || user.role !== payload.role) return null;
  return user as AuthUser;
}
