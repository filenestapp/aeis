import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  return forwardAuthenticatedJSON(request, "/api/v1/school-follows");
}
