import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function POST(request: NextRequest, context: RouteContext<"/api/invitations/[token]/accept">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { token } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/invitations/${encodeURIComponent(token)}/accept`, { method: "POST" });
}
