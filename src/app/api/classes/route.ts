import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { createClassSchema } from "@/lib/validation";
import { createClass, listClasses } from "@/services/classes.service";

export const GET = withAuth(undefined, async (_request, _ctx, user) => {
  return NextResponse.json(await listClasses(user));
});

export const POST = withAuth(["ADMIN"], async (request, _ctx, user) => {
  const input = await request.json().then((b) => createClassSchema.parse(b));
  const created = await createClass(input, user);
  return NextResponse.json(created, { status: 201 });
});
