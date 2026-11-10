import type { NextRequest } from "next/server";
import { API_INTERNAL_URL, privateResponse, readJSONResponse, SESSION_COOKIE_NAME, unavailableResponse } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return privateResponse({ error: { code: "AUTH_SESSION_INVALID", message: "Sign in to continue" } }, 401);
  }
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/session`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return privateResponse(await readJSONResponse(response), response.status);
  } catch {
    return unavailableResponse();
  }
}
