import type { NextRequest } from "next/server";
import { API_INTERNAL_URL, privateResponse, readJSONResponse, trustedRequestOrigin, unavailableResponse } from "@/lib/server-api";

export async function POST(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return privateResponse({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, 403);
  }
  try {
    const body = await request.text();
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/auth/challenges`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": request.headers.get("user-agent") ?? "sg-school-web",
      },
      body,
      cache: "no-store",
    });
    const payload = await readJSONResponse(response) as { data?: { devToken?: string; status: string; expiresAt: string } };
    if (response.ok && payload.data?.devToken) {
      const verifyURL = new URL("/auth/verify", request.url);
      verifyURL.searchParams.set("token", payload.data.devToken);
      return privateResponse({ data: { status: payload.data.status, expiresAt: payload.data.expiresAt, devVerifyUrl: `${verifyURL.pathname}${verifyURL.search}` } }, response.status);
    }
    return privateResponse(payload, response.status);
  } catch {
    return unavailableResponse();
  }
}
