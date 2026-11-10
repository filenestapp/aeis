/**
 * Headers that tell the Go API which visitor a proxied request belongs to, so
 * its per-client rate limits apply to the visitor instead of to this server.
 *
 * Next.js fills `x-forwarded-for` with the socket address when no upstream
 * proxy set it. Without a trusted proxy that overwrites the header, a visitor
 * can choose this value; the API's global limit still caps total usage.
 */
export function forwardedClientHeaders(headers: Headers): Record<string, string> {
  const chain = headers.get("x-forwarded-for")?.trim() || headers.get("x-real-ip")?.trim();
  return chain ? { "X-Forwarded-For": chain } : {};
}
