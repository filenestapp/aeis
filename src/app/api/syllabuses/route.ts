import type { NextRequest } from "next/server";
import { API_INTERNAL_URL } from "@/lib/server-api";

export async function GET(request: NextRequest) {
  try {
    const upstream = await fetch(`${API_INTERNAL_URL}/api/v1/syllabuses${request.nextUrl.search}`, {
      headers: { Accept: "application/json", "User-Agent": "sg-school-web" },
      cache: "no-store",
    });
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    });
  } catch {
    return Response.json(
      { error: { code: "SYLLABUS_SERVICE_UNAVAILABLE", message: "The syllabus service is temporarily unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
