import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/http";
import { updateUserSchema } from "@/lib/validation";
import { deleteUser, updateUser } from "@/services/users.service";

type Ctx = { params: Promise<{ id: string }> };

const deleteBodySchema = z.object({
  accessCode: z.string().trim().max(128).optional().nullable(),
  mode: z.enum(["hard", "soft"]).optional(),
});

export const PATCH = withAuth<Ctx>(["ADMIN"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => updateUserSchema.parse(b));
  const updated = await updateUser(id, input, user);
  return NextResponse.json(updated);
});

export const DELETE = withAuth<Ctx>(["ADMIN"], async (request, { params }, user) => {
  const { id } = await params;
  const text = await request.text();
  const body = text ? deleteBodySchema.parse(JSON.parse(text)) : {};
  return NextResponse.json(await deleteUser(id, user, body));
});
