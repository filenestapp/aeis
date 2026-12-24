import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { isTrackedPath } from "./analytics-boundary";

const app = join(process.cwd(), "src/app");
const routes = readdirSync(app, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "page.tsx")
  .map((entry) => relative(app, entry.parentPath));
const url = (route: string) => `/${route.split("/").filter((part) => !part.startsWith("(")).join("/")}`;

describe("isTrackedPath", () => {
  it("excludes every page in the signed-in and sign-in route groups", () => {
    const excluded = routes.filter((route) => /^\((app|auth)\)/.test(route)).map(url);
    expect(excluded).toEqual(expect.arrayContaining(["/login", "/register", "/invite/accept", "/auth/verify", "/onboarding/students/new", "/plan"]));
    for (const path of excluded) {
      expect(isTrackedPath(path), path).toBe(false);
      expect(isTrackedPath(`/en-SG${path}`), path).toBe(false);
    }
  });

  it.each(["/learn", "/zh-SG/learn", "/learn/session/1", "/timeline", "/not-listed", "/schoolsx"])("excludes %s", (path) => {
    expect(isTrackedPath(path)).toBe(false);
  });

  it.each(["/", "/zh-SG", "/en-SG/", "/schools", "/zh-SG/schools/ai-tong", "/en-SG/guides/p1-registration", "/compare"])("allows %s", (path) => {
    expect(isTrackedPath(path)).toBe(true);
  });
});
