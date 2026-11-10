import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function POST(request: NextRequest, context: RouteContext<"/api/grading/reviews/[reviewId]/resolve">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { reviewId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/grading/reviews/${encodeURIComponent(reviewId)}/resolve`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: await request.text(),
  });
}
