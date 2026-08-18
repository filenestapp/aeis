import type { Metadata } from "next";
import { Suspense } from "react";
import { AcceptFamilyInvitation } from "@/components/accept-family-invitation";
import { familyContent as content } from "@/lib/family-content.zh-SG";

export const metadata: Metadata = {
  title: "接受家庭邀请",
  robots: { index: false, follow: false },
};

export default function AcceptInvitationPage() {
  return <Suspense fallback={<main><p>{content.accepting}</p></main>}><AcceptFamilyInvitation /></Suspense>;
}
