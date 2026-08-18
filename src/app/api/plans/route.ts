import { NextRequest, NextResponse } from "next/server";

const API_URL = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:18080";

export async function POST(request: NextRequest) {
  try {
    const body = await request.text();
    const response = await fetch(`${API_URL}/api/v1/ai/psle-plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      cache: "no-store",
    });
    const payload = await response.json();
    return NextResponse.json(payload, { status: response.status });
  } catch {
    return NextResponse.json({ error: "planning service unavailable" }, { status: 503 });
  }
}
