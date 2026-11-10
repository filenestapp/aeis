import { describe, expect, it } from "vitest";
import { defaultLocale, localeFromPathname, localizedPath, normalizeLocale, withoutLocale } from "./locale";

describe("locale routing helpers", () => {
  it("uses the configured default when no explicit locale is provided", () => {
    expect(defaultLocale).toBe("zh-SG");
    expect(normalizeLocale(undefined)).toBe(defaultLocale);
  });

  it("preserves a path and query string when changing language", () => {
    expect(localizedPath("en-SG", "/zh-SG/news?page=2")).toBe("/en-SG/news?page=2");
    expect(localizedPath("zh-SG", "/articles/42")).toBe("/zh-SG/articles/42");
  });

  it("extracts and removes only the language path segment", () => {
    expect(localeFromPathname("/en-SG/schools")).toBe("en-SG");
    expect(withoutLocale("/en-SG/schools?q=ai")).toBe("/schools?q=ai");
    expect(withoutLocale("/schools?q=ai")).toBe("/schools?q=ai");
  });
});
