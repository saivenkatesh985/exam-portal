import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { importUsersSchema } from "@/lib/validation";
import { importUsers } from "@/services/users.service";

export const POST = withAuth(["ADMIN"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => importUsersSchema.parse(b));
  const result = await importUsers(input, user);
  return NextResponse.json(input.preview ? { ...result, imported: 0, previewOnly: true } : result);
});
