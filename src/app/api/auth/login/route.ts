import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { setSessionCookie, signSession, verifyPassword } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { HttpError, jsonError, parseJson } from "@/lib/http";
import { postAuthRedirect } from "@/lib/rbac";

export async function POST(request: Request) {
  try {
    const { identifier, password, remember } = await parseJson(request, loginSchema);
    const trimmed = identifier.trim();
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: trimmed.toLowerCase() },
          { rollNo: trimmed.toUpperCase() },
          { employeeId: trimmed.toUpperCase() },
        ],
      },
    });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, "Invalid Roll No / Email or password");
    }
    if (!user.isActive) throw new HttpError(403, "This account has been deactivated. Contact your administrator.");

    const token = await signSession({ userId: user.id, role: user.role as "ADMIN" | "FACULTY" | "STUDENT", email: user.email });
    await setSessionCookie(token, remember !== false);
    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        adminLevel: user.adminLevel,
        branch: user.branch,
        employeeId: user.employeeId,
        studentClass: user.studentClass,
        section: user.section,
        year: user.year,
        semester: user.semester,
        rollNo: user.rollNo,
        mustChangePassword: user.mustChangePassword,
        totpEnabled: user.totpEnabled,
      },
      mustChangePassword: user.mustChangePassword,
      requiresTotpSetup: (user.role === "STUDENT" || user.role === "FACULTY") && !user.totpEnabled,
      redirectTo: user.mustChangePassword ? "/change-password" : postAuthRedirect(user as { role: "ADMIN" | "FACULTY" | "STUDENT"; totpEnabled: boolean }),
    });
  } catch (error) {
    return jsonError(error);
  }
}
