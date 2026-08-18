import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function PATCH(request: NextRequest, context: RouteContext<"/api/learning/attempts/[attemptId]">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { attemptId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/learning/attempts/${encodeURIComponent(attemptId)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: await request.text(),
  });
}
