import type { Metadata } from "next";
import { SubscriptionOverview } from "@/components/subscription-overview";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getSubscriptionContent } from "@/lib/subscription-content";
import { getRequestLocale } from "@/lib/request-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getSubscriptionContent(locale).title };
}

export default async function SubscriptionPage() {
  const resolution = await resolveCurrentContext();
  if (resolution.state !== "authenticated") return null;
  return <SubscriptionOverview context={resolution.context} />;
}
