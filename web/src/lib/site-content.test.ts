import { describe, expect, it } from "vitest";
import { supportedLocales } from "@/lib/locale";
import { getSiteContent } from "@/lib/site-content";

describe("public navigation", () => {
  it.each(supportedLocales)("does not offer the question bank in %s", (locale) => {
    const hrefs = getSiteContent(locale).navigation.map((item) => item.href);
    expect(hrefs).toContain("/schools");
    expect(hrefs).not.toContain("/question-bank");
  });
});
