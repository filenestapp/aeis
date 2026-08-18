import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { API_INTERNAL_URL, readJSONResponse, SESSION_COOKIE_NAME, trustedRequestOrigin, unavailableResponse } from "@/lib/server-api";
import type { SessionUser } from "@/lib/auth-contract";

type VerifyPayload = {
  data?: {
    sessionToken: string;
    expiresAt: string;
    user: SessionUser;
  };
};

export async function POST(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return NextResponse.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, { status: 403 });
  }
  try {
    const body = await request.text();
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/auth/challenges/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": request.headers.get("user-agent") ?? "sg-school-web",
      },
      body,
      cache: "no-store",
    });
    const payload = await readJSONResponse(response) as VerifyPayload;
    if (!response.ok || !payload.data?.sessionToken) {
      return NextResponse.json(payload, { status: response.status, headers: { "Cache-Control": "private, no-store" } });
    }

    const expiresAt = new Date(payload.data.expiresAt);
    const result = NextResponse.json({ data: { user: payload.data.user, expiresAt: payload.data.expiresAt } }, {
      status: 200,
      headers: { "Cache-Control": "private, no-store", Pragma: "no-cache" },
    });
    result.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: payload.data.sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
      priority: "high",
    });
    return result;
  } catch {
    return unavailableResponse();
  }
}
