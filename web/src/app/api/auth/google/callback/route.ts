import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { API_INTERNAL_URL, readJSONResponse, setSessionCookie, unavailableResponse } from "@/lib/server-api";

type AuthPayload = { data?: { sessionToken?: string; expiresAt?: string; user?: unknown } };

function safeNextPath(value: string | undefined) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/plan";
}

export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const code = request.nextUrl.searchParams.get("code") ?? "";
  const expectedState = request.cookies.get("sg_google_state")?.value ?? "";
  const nextPath = safeNextPath(request.cookies.get("sg_google_next")?.value);
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason)}`, request.url));
  if (!state || !code || !expectedState || state !== expectedState) return fail("google_state_invalid");
  const redirectURI = process.env.GOOGLE_REDIRECT_URI?.trim() || new URL("/api/auth/google/callback", request.url).toString();
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/auth/google/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": request.headers.get("user-agent") ?? "sg-school-web" },
      body: JSON.stringify({ code, redirectUri: redirectURI }),
      cache: "no-store",
    });
    const payload = await readJSONResponse(response) as AuthPayload;
    if (!response.ok || !payload.data?.sessionToken || !payload.data.expiresAt) return fail("google_failed");
    const result = NextResponse.redirect(new URL(nextPath, request.url));
    result.cookies.delete("sg_google_state");
    result.cookies.delete("sg_google_next");
    setSessionCookie(result, payload.data.sessionToken, payload.data.expiresAt);
    return result;
  } catch {
    return unavailableResponse();
  }
}
