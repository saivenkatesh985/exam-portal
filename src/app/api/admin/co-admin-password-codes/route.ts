import { NextResponse } from "next/server";
import { withSuperiorAdmin } from "@/lib/http";
import { coAdminCodeIssueSchema } from "@/lib/validation";
import { issueCoAdminCode, listCoAdminCodes } from "@/services/co-admin-code.service";

export const GET = withSuperiorAdmin("LIST_CO_ADMIN_CODES", async (_request, _ctx, user) => {
  return NextResponse.json(await listCoAdminCodes(user));
});

export const POST = withSuperiorAdmin("GENERATE_CO_ADMIN_CODE", async (request, _ctx, user) => {
  const input = await request.json().then((b) => coAdminCodeIssueSchema.parse(b));
  return NextResponse.json(await issueCoAdminCode(input, user), { status: 201 });
});
