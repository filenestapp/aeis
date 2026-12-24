import { describe, expect, it } from "vitest";
import { getLegalContent, type LegalDocumentKind } from "@/lib/legal-content";
import { legalFactKeys, legalFacts, type LegalFacts } from "@/lib/legal-facts";
import { LEGAL_DOCUMENT_VERSION, legalDraftPreview, missingLegalFacts, resolveLegalPolicy, UNPUBLISHED_POLICY_VERSION, unpublishedLegalPolicy } from "@/lib/legal-policy";
import { supportedLocales } from "@/lib/locale";

const confirmed = Object.fromEntries(legalFactKeys.map((key) => [key, { "zh-SG": "已确认", "en-SG": "confirmed" }])) as LegalFacts;

describe("legal publication switch", () => {
  it("is off by default, even with every fact confirmed", () => {
    expect(resolveLegalPolicy({}, confirmed)).toEqual(unpublishedLegalPolicy);
    expect(resolveLegalPolicy({ LEGAL_POLICY_VERSION: "" }, confirmed)).toEqual(unpublishedLegalPolicy);
  });

  it("ignores values that do not name this document version", () => {
    for (const value of ["1", "true", UNPUBLISHED_POLICY_VERSION, "2099-01-01"]) {
      expect(resolveLegalPolicy({ LEGAL_POLICY_VERSION: value }, confirmed).published).toBe(false);
    }
  });

  it("stays off while a fact is missing in either language", () => {
    const partial: LegalFacts = { ...confirmed, hosting: { "zh-SG": "已确认", "en-SG": " " } };
    expect(missingLegalFacts(partial)).toEqual(["hosting"]);
    expect(resolveLegalPolicy({ LEGAL_POLICY_VERSION: LEGAL_DOCUMENT_VERSION }, partial)).toEqual(unpublishedLegalPolicy);
  });

  it("publishes and records the document version when both conditions hold", () => {
    expect(resolveLegalPolicy({ LEGAL_POLICY_VERSION: LEGAL_DOCUMENT_VERSION }, confirmed)).toEqual({ published: true, policyVersion: LEGAL_DOCUMENT_VERSION });
  });

  it("uses a new version, in the format the API accepts", () => {
    expect(LEGAL_DOCUMENT_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(LEGAL_DOCUMENT_VERSION > UNPUBLISHED_POLICY_VERSION).toBe(true);
  });

  it("never previews the draft in production", () => {
    expect(legalDraftPreview({ NODE_ENV: "production", LEGAL_DRAFT_PREVIEW: "1" })).toBe(false);
    expect(legalDraftPreview({ NODE_ENV: "development" })).toBe(false);
    expect(legalDraftPreview({ NODE_ENV: "development", LEGAL_DRAFT_PREVIEW: "1" })).toBe(true);
  });
});

describe("legal documents", () => {
  const text = (kind: LegalDocumentKind, locale: (typeof supportedLocales)[number]) => JSON.stringify(getLegalContent(locale)[kind].sections);
  const facts = (value: string) => [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();

  it.each(["privacy", "terms"] as const)("covers the same sections and facts in both languages: %s", (kind) => {
    const [first, second] = supportedLocales;
    expect(getLegalContent(first)[kind].sections.map((section) => section.id)).toEqual(getLegalContent(second)[kind].sections.map((section) => section.id));
    expect(facts(text(kind, first))).toEqual(facts(text(kind, second)));
  });

  it("uses every fact, and no unknown one", () => {
    const used = new Set(supportedLocales.flatMap((locale) => [...facts(text("privacy", locale)), ...facts(text("terms", locale))]));
    expect([...used].sort()).toEqual(Object.keys(legalFacts).sort());
  });
});
