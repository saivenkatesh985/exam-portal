import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { enrollSchema } from "@/lib/validation";
import { enrollUsers } from "@/services/classes.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withAuth<Ctx>(["ADMIN"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => enrollSchema.parse(b));
  return NextResponse.json(await enrollUsers(id, input, user, false));
});

export const DELETE = withAuth<Ctx>(["ADMIN"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => enrollSchema.parse(b));
  return NextResponse.json(await enrollUsers(id, input, user, true));
});
