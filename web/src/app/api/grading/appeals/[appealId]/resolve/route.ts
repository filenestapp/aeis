import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function POST(request: NextRequest, context: RouteContext<"/api/grading/appeals/[appealId]/resolve">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { appealId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/grading/appeals/${encodeURIComponent(appealId)}/resolve`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: await request.text(),
  });
}
