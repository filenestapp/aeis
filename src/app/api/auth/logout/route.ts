import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { API_INTERNAL_URL, readJSONResponse, SESSION_COOKIE_NAME, trustedRequestOrigin } from "@/lib/server-api";

export async function POST(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return NextResponse.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  let status = 200;
  let payload: unknown = { data: { status: "signed_out" } };
  if (token) {
    try {
      const response = await fetch(`${API_INTERNAL_URL}/api/v1/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      status = response.status;
      payload = await readJSONResponse(response);
    } catch {
      status = 503;
      payload = { error: { code: "AUTH_SERVICE_UNAVAILABLE", message: "Authentication is temporarily unavailable" } };
    }
  }
  const result = NextResponse.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
  result.cookies.delete(SESSION_COOKIE_NAME);
  return result;
}
