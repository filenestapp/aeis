// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { canonicalPath, localeAlternates } from "./seo";

vi.mock("./api", () => ({
  getSchools: vi.fn(async ({ level, offset }: { level: string; offset: number }) => (level === "primary" && offset === 0 ? [{ slug: "elias-park" }] : [])),
  getContentList: vi.fn(async () => ({ data: [] })),
}));

describe("canonicalPath", () => {
  it("drops the trailing slash on the localized home page", () => {
    expect(canonicalPath("zh-SG", "/")).toBe("/zh-SG");
    expect(canonicalPath("en-SG", "/")).toBe("/en-SG");
  });

  it("prefixes nested paths", () => {
    expect(canonicalPath("en-SG", "/schools/elias-park")).toBe("/en-SG/schools/elias-park");
  });
});

describe("localeAlternates", () => {
  it("returns the canonical plus every hreflang and x-default", () => {
    expect(localeAlternates("en-SG", "/guides/dsa")).toEqual({
      canonical: "/en-SG/guides/dsa",
      languages: { "zh-SG": "/zh-SG/guides/dsa", "en-SG": "/en-SG/guides/dsa", "x-default": "/zh-SG/guides/dsa" },
    });
  });
});

describe("sitemap", () => {
  it("lists only locale-prefixed canonical URLs with hreflang alternates", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const entries = await sitemap();
    const urls = entries.map((entry) => new URL(entry.url).pathname);
    expect(urls.every((path) => /^\/(zh-SG|en-SG)(\/|$)/.test(path))).toBe(true);
    expect(urls).toContain("/zh-SG/schools/elias-park");
    expect(urls).toContain("/en-SG/schools/elias-park");
    const school = entries.find((entry) => entry.url.endsWith("/en-SG/schools/elias-park"));
    expect(school?.alternates?.languages).toMatchObject({ "zh-SG": expect.stringMatching(/\/zh-SG\/schools\/elias-park$/) });
    expect(school?.lastModified).toBeUndefined();
  });
});
