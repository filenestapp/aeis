import { NextRequest, NextResponse } from "next/server";

import { forwardedClientHeaders } from "@/lib/client-ip";
import { API_INTERNAL_URL, trustedRequestOrigin } from "@/lib/server-api";

export async function POST(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return NextResponse.json({ error: "request origin is not allowed" }, { status: 403 });
  }
  try {
    const body = await request.text();
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/ai/psle-plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...forwardedClientHeaders(request.headers) },
      body,
      cache: "no-store",
    });
    const payload = await response.json();
    const headers = new Headers();
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) headers.set("Retry-After", retryAfter);
    return NextResponse.json(payload, { status: response.status, headers });
  } catch {
    return NextResponse.json({ error: "planning service unavailable" }, { status: 503 });
  }
}
