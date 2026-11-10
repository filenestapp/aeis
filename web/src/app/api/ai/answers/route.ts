import { NextRequest } from "next/server";
import { forwardedClientHeaders } from "@/lib/client-ip";
import { API_INTERNAL_URL, readJSONResponse, trustedRequestOrigin } from "@/lib/server-api";

export async function POST(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return Response.json({ error: { code: "REQUEST_ORIGIN_INVALID", message: "The request origin is not allowed" } }, { status: 403 });
  }
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/ai/answers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept-Language": request.headers.get("accept-language") ?? "zh-SG",
        "User-Agent": request.headers.get("user-agent") ?? "sg-school-web",
        ...forwardedClientHeaders(request.headers),
      },
      body: await request.text(),
      cache: "no-store",
    });
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) headers.set("Retry-After", retryAfter);
    return Response.json(await readJSONResponse(response), { status: response.status, headers });
  } catch {
    return Response.json({ error: { code: "AI_SERVICE_UNAVAILABLE", message: "The AI service is temporarily unavailable" } }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
