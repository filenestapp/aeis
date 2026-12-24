import { describe, expect, it } from "vitest";
import { getGuides } from "@/lib/guides";
import { getP1RuleChangeContent } from "@/lib/p1-rule-change";
import { isTwoTrackSchool, p1RuleChange, p1RuleChangeSources, twoTrackSchools } from "@/lib/p1-rule-change-facts";
import { supportedLocales } from "@/lib/locale";

describe("P1 rules from the 2027 exercise", () => {
  it("lists the 12 schools from Annex A and matches other spellings of their names", () => {
    expect(new Set(twoTrackSchools).size).toBe(12);
    expect(isTwoTrackSchool("ANGLO-CHINESE SCHOOL (JUNIOR)")).toBe(true);
    expect(isTwoTrackSchool("Raffles Girls’ Primary School")).toBe(true);
    expect(isTwoTrackSchool("ST. MARGARET'S SCHOOL (PRIMARY)")).toBe(true);
    // Names close to a listed school must not match.
    expect(isTwoTrackSchool("St. Margaret's School (Secondary)")).toBe(false);
    expect(isTwoTrackSchool("CHIJ Primary (Toa Payoh)")).toBe(false);
    expect(isTwoTrackSchool("Anglo-Chinese School (Independent)")).toBe(false);
  });

  it.each(supportedLocales)("states MOE's numbers and cites only MOE pages in %s", (locale) => {
    const content = getP1RuleChangeContent(locale);
    const [reserved2C, reserved2B] = content.comparisonRows;
    expect(reserved2C[1]).toContain(String(p1RuleChange.reserved2C.before));
    expect(reserved2C[2]).toContain(String(p1RuleChange.reserved2C.after));
    expect(reserved2C[2]).toContain(String(p1RuleChange.smallIntakeBelow));
    expect(reserved2B[1]).toContain(String(p1RuleChange.reserved2B));
    expect(reserved2B[2]).toContain(String(p1RuleChange.reserved2B));
    expect(content.twoTrackIntro).toContain(`${p1RuleChange.publicHousingBelowPercent}%`);
    expect(content.sources.map((source) => source.url).sort()).toEqual(Object.values(p1RuleChangeSources).sort());
    expect(content.sources.every((source) => source.url.startsWith("https://www.moe.gov.sg/"))).toBe(true);
  });

  it.each(supportedLocales)("cites the framework change in the %s guide", (locale) => {
    const guide = getGuides(locale).find((item) => item.slug === "p1-registration");
    expect(guide?.sources.map((source) => source.url)).toContain(p1RuleChangeSources.framework);
    expect(guide?.faq.some((item) => item.answer.includes("40") && item.answer.includes("60"))).toBe(true);
  });
});
