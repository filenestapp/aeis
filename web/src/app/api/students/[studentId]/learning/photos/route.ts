import type { NextRequest } from "next/server";
import { forwardAuthenticatedJSON, privateResponse, trustedRequestOrigin } from "@/lib/server-api";

type Context = { params: Promise<{ studentId: string }> };
export async function GET(request: NextRequest, context: Context) {
  const { studentId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}/learning/photos`);
}
export async function POST(request: NextRequest, context: Context) {
  if (!trustedRequestOrigin(request)) return privateResponse({ error: { code: "REQUEST_ORIGIN_INVALID" } }, 403);
  const limit = 6 * 1024 * 1024 + 65536;
  if (Number(request.headers.get("content-length")) > limit) return privateResponse({ error: { code: "PHOTO_INVALID" } }, 413);
  const reader = request.body?.getReader();
  if (!reader) return privateResponse({ error: { code: "PHOTO_INVALID" } }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); return privateResponse({ error: { code: "PHOTO_INVALID" } }, 413); }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  const { studentId } = await context.params;
  return forwardAuthenticatedJSON(request, `/api/v1/students/${encodeURIComponent(studentId)}/learning/photos`, {
    method: "POST", headers: { "Content-Type": request.headers.get("content-type") ?? "application/octet-stream" }, body,
  });
}
