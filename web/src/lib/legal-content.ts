import { legalContent as english } from "./legal-content.en-SG";
import { legalContent as chinese } from "./legal-content.zh-SG";
import type { Locale } from "./locale";

/** A paragraph, or a list. `{{key}}` inserts a value from legal-facts.ts. */
export type LegalBlock = string | string[];
export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };
export type LegalDocument = { title: string; description: string; summary: string; sections: LegalSection[] };
export type LegalDocumentKind = "privacy" | "terms";

export type LegalContent = {
  privacy: LegalDocument;
  terms: LegalDocument;
  version: string;
  contents: string;
  draftTitle: string;
  draftBody: string;
  unconfirmed: string;
  /** Shown where an account can be created and where a student profile starts. */
  accountNotice: { before: string; and: string; after: string };
  profileConsent: { before: string; and: string; after: string };
};

export function getLegalContent(locale: Locale): LegalContent {
  return locale === "en-SG" ? english : chinese;
}
