import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

function rejectOrigin() {
  return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if (!trustedRequestOrigin(request)) return rejectOrigin();
  const { slug } = await params;
  return forwardAuthenticatedJSON(request, `/api/v1/school-follows/${encodeURIComponent(slug)}`, { method: "PUT" });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if (!trustedRequestOrigin(request)) return rejectOrigin();
  const { slug } = await params;
  return forwardAuthenticatedJSON(request, `/api/v1/school-follows/${encodeURIComponent(slug)}`, { method: "DELETE" });
}
