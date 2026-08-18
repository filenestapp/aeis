import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, trustedRequestOrigin } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/students/[studentId]/goals">) {
  const { studentId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}/goals`);
}

export async function POST(request: NextRequest, context: RouteContext<"/api/students/[studentId]/goals">) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const { studentId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}/goals`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: await request.text(),
  });
}
