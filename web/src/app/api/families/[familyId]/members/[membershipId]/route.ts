import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function DELETE(request: NextRequest, context: RouteContext<"/api/families/[familyId]/members/[membershipId]">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { familyId, membershipId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/members/${encodeURIComponent(membershipId)}`, { method: "DELETE" });
}
