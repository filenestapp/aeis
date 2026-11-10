import type { NextRequest } from "next/server";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";

type RouteContext = { params: Promise<{ itemId: string; assetIndex: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { itemId, assetIndex } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(itemId) || !/^\d+$/.test(assetIndex)) {
    return new Response(null, { status: 404 });
  }
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return new Response(null, { status: 401 });
  try {
    const upstream = await fetch(
      `${API_INTERNAL_URL}/api/v1/question-bank/items/${encodeURIComponent(itemId)}/assets/${assetIndex}`,
      { headers: { Authorization: `Bearer ${token}`, "User-Agent": "sg-school-web" }, cache: "no-store" },
    );
    const headers = new Headers();
    const contentType = upstream.headers.get("content-type");
    if (contentType) headers.set("Content-Type", contentType);
    headers.set("Cache-Control", "private, no-store");
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
