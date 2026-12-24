import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { createUserSchema } from "@/lib/validation";
import { createUser, listUsers } from "@/services/users.service";

export const GET = withAuth(["ADMIN"], async (request) => {
  const { searchParams } = new URL(request.url);
  const isActiveParam = searchParams.get("isActive");
  const data = await listUsers({
    role: searchParams.get("role") || undefined,
    classId: searchParams.get("classId") || undefined,
    search: searchParams.get("search") || undefined,
    isActive: isActiveParam === null ? undefined : isActiveParam === "true",
  });
  return NextResponse.json(data);
});

export const POST = withAuth(["ADMIN"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => createUserSchema.parse(b));
  const created = await createUser(input, user);
  return NextResponse.json(created, { status: 201 });
});
