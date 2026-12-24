import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { findInternalAddresses } from "../../scripts/check-client-bundle.mjs";
import { refreshP1Registration, refreshP1RegistrationWindows, refreshSyllabus, refreshSyllabuses } from "./browser-api";

describe("browser code and the internal API address", () => {
  it("refreshes public data through same-origin routes", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await refreshP1Registration({ fromYear: 2026, limit: 5000 });
    await refreshP1RegistrationWindows(2026);
    await refreshSyllabuses();
    await refreshSyllabus("a/b");
    vi.unstubAllGlobals();
    expect(fetchMock.mock.calls.map((call) => (call as unknown[])[0])).toEqual([
      "/api/p1-registration?fromYear=2026&limit=5000",
      "/api/p1-registration-windows?year=2026",
      "/api/syllabuses?limit=100",
      "/api/syllabuses/a%2Fb",
    ]);
  });

  // The build itself runs scripts/check-client-bundle.mjs on the real output.
  it("recognises internal addresses in built files", () => {
    expect(findInternalAddresses('let a="http://127.0.0.1:18080",b=`http://localhost:3000/x`')).toEqual(["http://127.0.0.1:18080", "http://localhost:3000/x"]);
    expect(findInternalAddresses('fetch("http://api:8080/v1")', "http://api:8080/")).toEqual(["http://api:8080"]);
    expect(findInternalAddresses('new URL(path,"http://localhost");fetch("/api/schools")')).toEqual([]);
  });

  it("imports only types from the server API module in client components", () => {
    const root = join(process.cwd(), "src");
    const offenders = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
      .filter((file) => {
        const source = readFileSync(join(root, file), "utf8");
        return /^\s*["']use client["']/.test(source) && /import (?!type)[^;]*from ["']@\/lib\/api["']/.test(source);
      });
    expect(offenders).toEqual([]);
  });
});
