import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { sessionCookieSecure } from "@/lib/server-api";

const stateCookie = "sg_google_state";
const nextCookie = "sg_google_next";

function safeNextPath(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/plan";
}

export function GET(request: NextRequest) {
  const clientID = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientID) {
    return NextResponse.redirect(new URL("/login?error=google_unavailable", request.url));
  }
  const callbackURL = process.env.GOOGLE_REDIRECT_URI?.trim() || new URL("/api/auth/google/callback", request.url).toString();
  const state = randomUUID();
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"));
  const googleURL = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleURL.searchParams.set("client_id", clientID);
  googleURL.searchParams.set("redirect_uri", callbackURL);
  googleURL.searchParams.set("response_type", "code");
  googleURL.searchParams.set("scope", "openid email profile");
  googleURL.searchParams.set("state", state);
  googleURL.searchParams.set("access_type", "online");
  googleURL.searchParams.set("prompt", "select_account");
  const response = NextResponse.redirect(googleURL);
  const cookie = { httpOnly: true, secure: sessionCookieSecure(), sameSite: "lax" as const, path: "/", maxAge: 600, priority: "high" as const };
  response.cookies.set({ ...cookie, name: stateCookie, value: state });
  response.cookies.set({ ...cookie, name: nextCookie, value: nextPath });
  return response;
}
