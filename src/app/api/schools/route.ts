import type { NextRequest } from "next/server";
import { API_INTERNAL_URL } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 120) {
    return Response.json({ data: [], meta: { limit: 8, offset: 0, count: 0, total: 0 } }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const params = new URLSearchParams({ q: query, limit: "8", offset: "0" });
  try {
    const upstream = await fetch(`${API_INTERNAL_URL}/api/v1/schools?${params}`, { headers: { Accept: "application/json", "User-Agent": "sg-school-web" }, cache: "no-store" });
    const contentType = upstream.headers.get("content-type") ?? "application/json";
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: { "Content-Type": contentType, "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: { code: "SCHOOL_SEARCH_UNAVAILABLE", message: "School search is temporarily unavailable" } }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
