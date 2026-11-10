// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

function forwardedLocale(response: Response): string | null {
  return response.headers.get("x-middleware-request-x-aeis-locale");
}

describe("locale proxy", () => {
  it("rewrites a prefixed path and forwards its locale", () => {
    const response = proxy(new NextRequest("http://localhost:3000/en-SG/methodology"));
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/methodology");
    expect(forwardedLocale(response)).toBe("en-SG");
  });

  it("renders unprefixed paths in the default locale", () => {
    const response = proxy(new NextRequest("http://localhost:3000/methodology"));
    expect(forwardedLocale(response)).toBe("zh-SG");
  });

  it("keeps the locale chosen on the first hop when Next replays the rewrite as a second request", () => {
    // Behind a reverse proxy the rewrite destination host differs from the
    // server's own host, so Next re-requests the unprefixed path through the
    // proxy again. That hop must not reset the locale to the default.
    const replay = new NextRequest("http://localhost:3000/methodology", { headers: { "x-aeis-locale": "en-SG" } });
    expect(forwardedLocale(proxy(replay))).toBe("en-SG");
  });

  it("ignores an unsupported inherited locale", () => {
    const request = new NextRequest("http://localhost:3000/methodology", { headers: { "x-aeis-locale": "fr-FR" } });
    expect(forwardedLocale(proxy(request))).toBe("zh-SG");
  });
});
