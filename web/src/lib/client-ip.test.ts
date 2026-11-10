import { describe, expect, it } from "vitest";

import { forwardedClientHeaders } from "./client-ip";

describe("forwardedClientHeaders", () => {
  it("passes the visitor's forwarding chain to the API", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.2" });
    expect(forwardedClientHeaders(headers)).toEqual({ "X-Forwarded-For": "203.0.113.9, 10.0.0.2" });
  });

  it("falls back to x-real-ip when no forwarding chain exists", () => {
    const headers = new Headers({ "x-real-ip": "198.51.100.4" });
    expect(forwardedClientHeaders(headers)).toEqual({ "X-Forwarded-For": "198.51.100.4" });
  });

  it("sends nothing when the client address is unknown", () => {
    expect(forwardedClientHeaders(new Headers())).toEqual({});
    expect(forwardedClientHeaders(new Headers({ "x-forwarded-for": "  " }))).toEqual({});
  });
});
