import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/jwt";
import { HOME_BY_ROLE } from "@/lib/rbac";
import type { Role } from "@/lib/validation";

const ROLE_PREFIX: Record<Role, string> = {
  ADMIN: "/admin",
  FACULTY: "/faculty",
  STUDENT: "/student",
};

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;

  // Guest landing page (signed-in users are redirected by src/app/page.tsx) and Help page.
  if (pathname === "/" || pathname === "/help") {
    return NextResponse.next();
  }

  // Zero-email self-service reset must be reachable before sign-in.
  if (pathname === "/api/auth/forgot-password/totp-reset") {
    return NextResponse.next();
  }

  if (pathname === "/login" || pathname === "/api/auth/login") {
    // Allow the login page to clear a stale JWT whose user no longer exists in the DB.
    const clearingStaleSession = pathname === "/login" && request.nextUrl.searchParams.get("stale") === "1";
    if (pathname === "/login" && session && !clearingStaleSession) {
      return NextResponse.redirect(new URL(HOME_BY_ROLE[session.role], request.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const allowedPrefix = ROLE_PREFIX[session.role];
  if (pathname.startsWith("/admin") && session.role !== "ADMIN") {
    return NextResponse.redirect(new URL(HOME_BY_ROLE[session.role], request.url));
  }
  if (pathname.startsWith("/faculty") && session.role !== "FACULTY" && session.role !== "ADMIN") {
    return NextResponse.redirect(new URL(HOME_BY_ROLE[session.role], request.url));
  }
  if (pathname.startsWith("/student") && session.role !== "STUDENT") {
    return NextResponse.redirect(new URL(HOME_BY_ROLE[session.role], request.url));
  }
  // Admins may view faculty pages; ensure admin-only paths stay protected
  if (!pathname.startsWith("/admin") && !pathname.startsWith("/faculty") && !pathname.startsWith("/student") && pathname.startsWith("/api/") && !allowedPrefix) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
