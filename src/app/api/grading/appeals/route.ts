import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  const status = request.nextUrl.searchParams.get("status");
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return forwardAuthenticatedJSON(request, `/api/v1/grading/appeals${query}`);
}
