import "server-only";

import { NextResponse, type NextRequest } from "next/server";

export const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:18080";
export const SESSION_COOKIE_NAME = "sg_session";

export function sessionCookieSecure() {
  const configured = process.env.SESSION_COOKIE_SECURE?.trim().toLowerCase();
  if (configured === "true") return true;
  if (configured === "false") return false;
  return process.env.NODE_ENV === "production";
}

export function setSessionCookie(response: NextResponse, sessionToken: string, expiresAt: string) {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: sessionToken,
    httpOnly: true,
    secure: sessionCookieSecure(),
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
    priority: "high",
  });
  return response;
}

export async function readJSONResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return { error: { code: "UPSTREAM_RESPONSE_INVALID", message: "The upstream service returned an invalid response" } };
  }
  return response.json();
}

export function trustedRequestOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const originURL = new URL(origin);
    const forwardedHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    return Boolean(forwardedHost && originURL.host === forwardedHost);
  } catch {
    return false;
  }
}

export function unavailableResponse() {
  return Response.json(
    { error: { code: "AUTH_SERVICE_UNAVAILABLE", message: "Authentication is temporarily unavailable" } },
    { status: 503, headers: { "Cache-Control": "private, no-store" } },
  );
}

export function privateResponse(payload: unknown, status: number) {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "private, no-store", Pragma: "no-cache" },
  });
}

export async function forwardAuthenticatedJSON(
  request: NextRequest,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return privateResponse({ error: { code: "AUTH_SESSION_INVALID", message: "Sign in to continue" } }, 401);
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("User-Agent", request.headers.get("user-agent") ?? "sg-school-web");
  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
  try {
    const response = await fetch(`${API_INTERNAL_URL}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
    return privateResponse(await readJSONResponse(response), response.status);
  } catch {
    return unavailableResponse();
  }
}
