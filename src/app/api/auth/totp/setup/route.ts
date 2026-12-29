import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import {
  generateTotpQrDataUrl,
  generateTotpSecret,
  generateTotpUri,
} from "@/lib/totp";

/** Student/Faculty only: issue a new TOTP secret + QR code without enabling it yet. */
export const POST = withAuth(["STUDENT", "FACULTY"], async (_request, _ctx, actor) => {
  const secret = generateTotpSecret();
  const label = actor.rollNo || actor.employeeId || actor.email;
  const otpauthUri = generateTotpUri(label, secret);
  const qrDataUrl = await generateTotpQrDataUrl(otpauthUri);
  return NextResponse.json({ secret, otpauthUri, qrDataUrl });
});
