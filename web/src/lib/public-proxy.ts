import "server-only";

import type { NextRequest } from "next/server";
import { API_INTERNAL_URL } from "@/lib/server-api";

/** Forwards a public, read-only query to the API. No cookies or tokens are passed on. */
export async function forwardPublicData(request: NextRequest, path: string): Promise<Response> {
  try {
    const upstream = await fetch(`${API_INTERNAL_URL}${path}${request.nextUrl.search}`, {
      headers: { Accept: "application/json", "User-Agent": "sg-school-web" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Cache-Control": upstream.ok ? "public, max-age=30" : "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: { code: "PUBLIC_DATA_UNAVAILABLE", message: "This data is temporarily unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
