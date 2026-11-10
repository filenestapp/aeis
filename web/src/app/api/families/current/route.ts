import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  return forwardAuthenticatedJSON(request, "/api/v1/families/current");
}

export async function PUT(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  return forwardAuthenticatedJSON(request, "/api/v1/families/current", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: await request.text(),
  });
}
