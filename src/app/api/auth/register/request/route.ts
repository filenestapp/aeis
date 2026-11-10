import type { NextRequest } from "next/server";
import { API_INTERNAL_URL, privateResponse, readJSONResponse, trustedRequestOrigin, unavailableResponse } from "@/lib/server-api";

export async function POST(request: NextRequest) {
  if (!trustedRequestOrigin(request)) {
    return privateResponse({ error: { code: "REQUEST_ORIGIN_INVALID", message: "Invalid request origin" } }, 403);
  }
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/auth/register/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": request.headers.get("user-agent") ?? "sg-school-web" },
      body: await request.text(),
      cache: "no-store",
    });
    return privateResponse(await readJSONResponse(response), response.status);
  } catch {
    return unavailableResponse();
  }
}
