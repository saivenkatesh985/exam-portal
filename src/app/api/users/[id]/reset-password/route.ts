import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { z } from "zod";
import { updateUser } from "@/services/users.service";

type Ctx = { params: Promise<{ id: string }> };

const schema = z.object({
  password: z.string().min(1, "Temporary password is required"),
  adminAccessCode: z.string().trim().max(128).optional().nullable(),
  accessCode: z.string().trim().max(20).optional().nullable(),
});

export const POST = withAuth<Ctx>(["ADMIN"], async (request, { params }, user) => {
  const { id } = await params;
  const input = await request.json().then((b) => schema.parse(b));
  return NextResponse.json(
    await updateUser(id, { password: input.password, mustChangePassword: true, adminAccessCode: input.adminAccessCode, accessCode: input.accessCode }, user)
  );
});
