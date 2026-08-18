import { describe, expect, it } from "vitest";
import { isAPIError } from "./auth-contract";

describe("isAPIError", () => {
  it("accepts the stable API error envelope", () => {
    expect(isAPIError({ error: { code: "AUTH_RATE_LIMITED", message: "Try again later", requestId: "request-1" } })).toBe(true);
  });

  it("rejects legacy and incomplete error values", () => {
    expect(isAPIError({ error: "legacy error" })).toBe(false);
    expect(isAPIError({ error: { message: "Missing code" } })).toBe(false);
    expect(isAPIError(null)).toBe(false);
  });
});
