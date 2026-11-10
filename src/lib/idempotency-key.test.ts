import { afterEach, describe, expect, it, vi } from "vitest";
import { createIdempotencyKey } from "@/lib/idempotency-key";

describe("createIdempotencyKey", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the Web Crypto UUID when it is available", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "uuid-from-browser" });
    expect(createIdempotencyKey("student")).toBe("uuid-from-browser");
  });

  it("falls back on insecure development origins without randomUUID", () => {
    vi.stubGlobal("crypto", {});
    expect(createIdempotencyKey("student")).toMatch(/^student-[a-z0-9]+-[a-z0-9]+$/);
  });
});
