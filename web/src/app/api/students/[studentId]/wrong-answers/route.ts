import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest, context: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await context.params;
  const query = request.nextUrl.search;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}/wrong-answers${query}`);
}
