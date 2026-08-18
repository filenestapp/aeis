import type { Metadata } from "next";
import { SubscriptionOverview } from "@/components/subscription-overview";
import { resolveCurrentContext } from "@/lib/auth-session";

export const metadata: Metadata = { title: "订阅与权益" };

export default async function SubscriptionPage() {
  const resolution = await resolveCurrentContext();
  if (resolution.state !== "authenticated") return null;
  return <SubscriptionOverview context={resolution.context} />;
}
