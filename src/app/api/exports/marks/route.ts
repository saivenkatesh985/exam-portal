import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { exportQuerySchema } from "@/lib/validation";
import { exportMarksheet } from "@/services/exports.service";

export const GET = withAuth(["ADMIN", "FACULTY"], async (request, _ctx, user) => {
  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  const query = exportQuerySchema.parse(params);
  const result = await exportMarksheet(query, user);
  return new NextResponse(new Uint8Array(result.data), {
    status: 200,
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "X-Record-Count": String(result.count),
      "X-Export-Hash": result.exportHash,
      "X-Exported-At-IST": encodeURIComponent(result.exportedAtIst),
      "Cache-Control": "no-store",
    },
  });
});
