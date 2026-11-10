import type { NextRequest } from "next/server";
import { API_INTERNAL_URL } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  try {
    const upstream = await fetch(`${API_INTERNAL_URL}/api/v1/schools/nearby${request.nextUrl.search}`, {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "sg-school-web" },
      cache: "no-store",
    });
    const headers = new Headers({ "Content-Type": upstream.headers.get("content-type") || "application/json" });
    headers.set("Cache-Control", "private, no-store");
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch {
    return Response.json({ error: { code: "SCHOOL_SEARCH_UNAVAILABLE", message: "The school search service is temporarily unavailable" } }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
