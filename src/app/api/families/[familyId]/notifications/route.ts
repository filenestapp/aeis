import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/families/[familyId]/notifications">) {
  const { familyId } = await context.params;
  const query = request.nextUrl.search;
  return forwardAuthenticatedJSON(request, `/api/v1/families/${encodeURIComponent(familyId)}/notifications${query}`);
}
