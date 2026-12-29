import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSessionUser, type AuthUser } from "@/lib/auth";
import type { Role } from "@/lib/validation";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function jsonError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message, details: error.details }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 }
    );
  }
  console.error("[API ERROR]", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export async function requireUser(roles?: Role[]): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Authentication required");
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "You do not have permission to perform this action");
  return user;
}

export async function parseJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
  return schema.parse(body);
}

export type RouteContext = { params: Promise<{}> };

type GuardedHandler<TContext = RouteContext> = (
  request: Request,
  context: TContext,
  user: AuthUser
) => Promise<Response>;

/** Wraps a route handler with authentication, optional role check, and consistent error handling. */
/** Endpoints reachable while Student/Faculty still need to complete mandatory TOTP enrollment. */
const TOTP_SETUP_ALLOWLIST = new Set([
  "/api/auth/totp/setup",
  "/api/auth/totp/verify-setup",
  "/api/auth/totp/status",
  "/api/auth/me",
  "/api/auth/logout",
  "/api/auth/change-password",
]);

export function withAuth<TContext = RouteContext>(roles: Role[] | undefined, handler: GuardedHandler<TContext>) {
  return async (request: Request, context: TContext): Promise<Response> => {
    try {
      const user = await requireUser(roles);
      const pathname = new URL(request.url).pathname;
      if (
        (user.role === "STUDENT" || user.role === "FACULTY") &&
        !user.totpEnabled &&
        !TOTP_SETUP_ALLOWLIST.has(pathname)
      ) {
        throw new HttpError(403, "Authenticator App setup is required before using the portal");
      }
      return await handler(request, context, user);
    } catch (error) {
      return jsonError(error);
    }
  };
}

/** Restricts a route to Primary/Superior Admins (never Co-Admins), with AuditLog on denial. */
export function withSuperiorAdmin<TContext = RouteContext>(
  contextName: string,
  handler: GuardedHandler<TContext>
) {
  return withAuth<TContext>(["ADMIN"], async (request, ctx, user) => {
    const { requireSuperiorAdmin } = await import("@/lib/admin-security");
    await requireSuperiorAdmin(user, contextName);
    return handler(request, ctx, user);
  });
}
