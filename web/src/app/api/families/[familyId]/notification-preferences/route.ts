import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/families/[familyId]/notification-preferences">) {
  const { familyId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/notification-preferences`);
}

export async function PUT(request: NextRequest, context: RouteContext<"/api/families/[familyId]/notification-preferences">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { familyId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/notification-preferences`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: await request.text(),
  });
}
