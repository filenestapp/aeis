import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "@/components/legal-document";
import { getLegalContent, type LegalDocumentKind } from "./legal-content";
import { legalDraftPreview, resolveLegalPolicy } from "./legal-policy";
import { getRequestLocale } from "./request-locale";
import { localeAlternates } from "./seo";

export async function legalPageMetadata(kind: LegalDocumentKind): Promise<Metadata> {
  const locale = await getRequestLocale();
  if (!resolveLegalPolicy().published) return { robots: { index: false, follow: false } };
  const document = getLegalContent(locale)[kind];
  return { title: document.title, description: document.description, alternates: localeAlternates(locale, `/${kind}`) };
}

export async function LegalPage({ kind }: Readonly<{ kind: LegalDocumentKind }>) {
  // Reading the locale opts the route into request-time rendering, so the
  // publication switch is read when the page is served, not at build time.
  const locale = await getRequestLocale();
  const { published } = resolveLegalPolicy();
  if (!published && !legalDraftPreview()) notFound();
  return <LegalDocument kind={kind} locale={locale} draft={!published} />;
}
