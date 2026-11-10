import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/students/[studentId]/learning/analytics">) {
  const { studentId } = await context.params;
  const query = request.nextUrl.search;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}/learning/analytics${query}`);
}
