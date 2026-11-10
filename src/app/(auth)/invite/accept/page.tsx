import type { Metadata } from "next";
import { Suspense } from "react";
import { AcceptFamilyInvitation } from "@/components/accept-family-invitation";
import { getInvitationContent } from "@/lib/invitation-content";
import { getRequestLocale } from "@/lib/request-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getInvitationContent(locale);
  return { title: content.acceptTitle, robots: { index: false, follow: false } };
}

export default async function AcceptInvitationPage() {
  const locale = await getRequestLocale();
  const content = getInvitationContent(locale);
  return <Suspense fallback={<main><p>{content.accepting}</p></main>}><AcceptFamilyInvitation /></Suspense>;
}
