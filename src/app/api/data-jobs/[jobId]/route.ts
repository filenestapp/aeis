import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/data-jobs/[jobId]">) {
  const { jobId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/data-jobs/${encodeURIComponent(jobId)}`);
}
