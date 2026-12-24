"use client";

import Link from "next/link";
import { createContext, useContext } from "react";
import { useLocale } from "@/components/locale-provider";
import { getLegalContent } from "@/lib/legal-content";
import { unpublishedLegalPolicy, type LegalPolicy } from "@/lib/legal-policy";
import { localizedPath } from "@/lib/locale";

const LegalPolicyContext = createContext<LegalPolicy>(unpublishedLegalPolicy);

export function LegalPolicyProvider({ policy, children }: Readonly<{ policy: LegalPolicy; children: React.ReactNode }>) {
  return <LegalPolicyContext.Provider value={policy}>{children}</LegalPolicyContext.Provider>;
}

export function useLegalPolicy(): LegalPolicy {
  return useContext(LegalPolicyContext);
}

function DocumentLink({ kind }: Readonly<{ kind: "privacy" | "terms" }>) {
  const locale = useLocale();
  return <Link href={localizedPath(locale, `/${kind}`)} target="_blank" style={{ textDecoration: "underline" }}>{getLegalContent(locale)[kind].title}</Link>;
}

/** Notice where an account can be created, or `fallback` (if any) until the documents are published. */
export function LegalAccountNotice({ className, fallback }: Readonly<{ className?: string; fallback?: string }>) {
  const { published } = useLegalPolicy();
  const text = getLegalContent(useLocale()).accountNotice;
  if (!published) return fallback ? <p className={className}>{fallback}</p> : null;
  return <p className={className}><span>{text.before}<DocumentLink kind="terms" />{text.and}<DocumentLink kind="privacy" />{text.after}</span></p>;
}

/** Consent wording for a student profile, or `fallback` until the documents are published. */
export function LegalProfileConsent({ fallback }: Readonly<{ fallback: string }>) {
  const { published } = useLegalPolicy();
  const text = getLegalContent(useLocale()).profileConsent;
  if (!published) return <>{fallback}</>;
  return <>{text.before}<DocumentLink kind="privacy" />{text.and}<DocumentLink kind="terms" />{text.after}</>;
}
