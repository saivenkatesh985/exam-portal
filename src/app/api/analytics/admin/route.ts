import { NextResponse } from "next/server";
import { withAuth } from "@/lib/http";
import { getAdminAnalytics } from "@/services/analytics.service";

export const GET = withAuth(["ADMIN"], async (_request, _ctx, user) => {
  return NextResponse.json(await getAdminAnalytics(user));
});
