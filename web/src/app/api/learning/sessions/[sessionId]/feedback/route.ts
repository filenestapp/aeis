import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/learning/sessions/[sessionId]/feedback">) {
  const { sessionId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/learning/sessions/${encodeURIComponent(sessionId)}/feedback`);
}
