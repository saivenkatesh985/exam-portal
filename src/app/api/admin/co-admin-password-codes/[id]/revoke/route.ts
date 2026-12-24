import { NextResponse } from "next/server";
import { withSuperiorAdmin } from "@/lib/http";
import { revokeCoAdminCode } from "@/services/co-admin-code.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withSuperiorAdmin<Ctx>("REVOKE_CO_ADMIN_CODE", async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await revokeCoAdminCode(id, user));
});
