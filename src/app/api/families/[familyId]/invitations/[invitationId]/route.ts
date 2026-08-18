import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function DELETE(request: NextRequest, context: RouteContext<"/api/families/[familyId]/invitations/[invitationId]">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { familyId, invitationId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/invitations/${encodeURIComponent(invitationId)}`, { method: "DELETE" });
}
