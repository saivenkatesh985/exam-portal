import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { jsonError, parseJson, withAuth } from "@/lib/http";
import { postAuthRedirect } from "@/lib/rbac";
import { updateProfileSchema } from "@/lib/validation";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json({ user, redirectTo: postAuthRedirect(user) });
}

export const PATCH = withAuth(undefined, async (request, _ctx, actor) => {
  try {
    const input = await parseJson(request, updateProfileSchema);
    const updated = await prisma.user.update({
      where: { id: actor.id },
      data: {
        name: input.name,
        studentClass: input.studentClass === undefined ? undefined : input.studentClass || null,
        section: input.section === undefined ? undefined : input.section || null,
        year: input.year === undefined ? undefined : input.year || null,
        semester: input.semester === undefined ? undefined : input.semester || null,
        rollNo: input.rollNo === undefined ? undefined : input.rollNo || null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        studentClass: true,
        section: true,
        year: true,
        semester: true,
        rollNo: true,
        mustChangePassword: true,
        isActive: true,
      },
    });
    return NextResponse.json({ user: updated });
  } catch (error) {
    return jsonError(error);
  }
});
