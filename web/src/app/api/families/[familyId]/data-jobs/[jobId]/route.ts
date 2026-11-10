import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/families/[familyId]/data-jobs/[jobId]">) {
  const { familyId, jobId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/data-jobs/${encodeURIComponent(jobId)}`);
}
