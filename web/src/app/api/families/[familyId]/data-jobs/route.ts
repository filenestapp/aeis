import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/families/[familyId]/data-jobs">) {
  const { familyId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/data-jobs`);
}

export async function POST(request: NextRequest, context: RouteContext<"/api/families/[familyId]/data-jobs">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { familyId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/data-jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": request.headers.get("Idempotency-Key") ?? "" },
    body: await request.text(),
  });
}
