import { legalFactKeys, legalFacts, type LegalFactKey, type LegalFacts } from "./legal-facts";
import { supportedLocales } from "./locale";

/**
 * Version (and effective date) of the privacy policy and terms in
 * legal-content.*.ts. Change it whenever their meaning or a legal fact changes:
 * it is the value stored with each parent's consent.
 */
export const LEGAL_DOCUMENT_VERSION = "2026-12-24";

/** Recorded for consent given before the documents were published. */
export const UNPUBLISHED_POLICY_VERSION = "2026-08-16";

export type LegalPolicy = {
  /** Links and pages are public. */
  published: boolean;
  /** Version sent with the student-profile consent; the API must expect the same one. */
  policyVersion: string;
};

export const unpublishedLegalPolicy: LegalPolicy = { published: false, policyVersion: UNPUBLISHED_POLICY_VERSION };

type Environment = Readonly<Record<string, string | undefined>>;

export function missingLegalFacts(facts: LegalFacts = legalFacts): LegalFactKey[] {
  return legalFactKeys.filter((key) => supportedLocales.some((locale) => !facts[key][locale].trim()));
}

/**
 * The documents are public only when LEGAL_POLICY_VERSION names exactly this
 * version and every fact is confirmed. Anything else keeps the site as it was.
 */
export function resolveLegalPolicy(env: Environment = process.env, facts: LegalFacts = legalFacts): LegalPolicy {
  if (env.LEGAL_POLICY_VERSION?.trim() !== LEGAL_DOCUMENT_VERSION) return unpublishedLegalPolicy;
  if (missingLegalFacts(facts).length > 0) return unpublishedLegalPolicy;
  return { published: true, policyVersion: LEGAL_DOCUMENT_VERSION };
}

/** Lets a developer read the draft locally; it never works in a production build. */
export function legalDraftPreview(env: Environment = process.env): boolean {
  return env.NODE_ENV !== "production" && env.LEGAL_DRAFT_PREVIEW === "1";
}
