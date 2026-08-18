import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: RouteContext<"/api/students/[studentId]">) {
  const { studentId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}`);
}
