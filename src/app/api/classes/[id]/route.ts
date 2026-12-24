import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { updateClassSchema } from "@/lib/validation";
import { deleteClass, updateClass } from "@/services/classes.service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth<Ctx>(["ADMIN"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => updateClassSchema.parse(b));
  return NextResponse.json(await updateClass(id, input, user));
});

export const DELETE = withAuth<Ctx>(["ADMIN"], async (_request, { params }, user) => {
  const { id } = await params;
  return NextResponse.json(await deleteClass(id, user));
});
