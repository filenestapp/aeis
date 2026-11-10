import type { NextRequest } from "next/server";
import { API_INTERNAL_URL } from "@/lib/server-api";

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  if (!path?.length || path.some((segment) => !/^[a-z-]+$/.test(segment))) {
    return Response.json({ error: { code: "MAP_PATH_INVALID", message: "The map path is invalid" } }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${API_INTERNAL_URL}/api/v1/maps/${path.join("/")}${request.nextUrl.search}`, {
      method: "GET",
      headers: { Accept: request.headers.get("accept") || "application/json", "User-Agent": "sg-school-web" },
      cache: "no-store",
    });
    const headers = new Headers();
    const contentType = upstream.headers.get("content-type");
    if (contentType) headers.set("Content-Type", contentType);
    headers.set("Cache-Control", upstream.headers.get("cache-control") || "private, no-store");
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch {
    return Response.json({ error: { code: "MAP_SERVICE_UNAVAILABLE", message: "The map service is temporarily unavailable" } }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
