import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ comparisonId: string }> }) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { comparisonId } = await params;
  return forwardAuthenticatedJSON(request, `/api/v1/comparisons/${encodeURIComponent(comparisonId)}`, { method: "DELETE" });
}
