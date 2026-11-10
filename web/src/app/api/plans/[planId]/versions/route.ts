import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/plans/[planId]/versions">) {
  const { planId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/plans/${encodeURIComponent(planId)}/versions`);
}
