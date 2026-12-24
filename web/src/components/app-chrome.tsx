"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@/components/analytics";
import { AnalyticsBoundary, useDocumentTracked } from "@/components/analytics-boundary";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import type { CurrentContext } from "@/lib/auth-session";
import { LegalPolicyProvider } from "@/components/legal-provider";
import { LocaleProvider } from "@/components/locale-provider";
import type { LegalPolicy } from "@/lib/legal-policy";
import { withoutLocale, type Locale } from "@/lib/locale";

export function AppChrome({ children, context, signedIn, locale, legal, analytics }: Readonly<{ children: React.ReactNode; context?: CurrentContext; signedIn: boolean; locale: Locale; legal: LegalPolicy; analytics?: { gaId?: string; clarityId?: string } }>) {
  const pathname = usePathname();
  const appPathname = withoutLocale(pathname);
  const privateRoutes = ["/plan", "/account", "/onboarding", "/learn", "/timeline", "/invite", "/question-bank"];
  const minimal = appPathname === "/login" || appPathname === "/register" || appPathname.startsWith("/auth/") || privateRoutes.some((route) => appPathname === route || appPathname.startsWith(`${route}/`));
  const tracked = useDocumentTracked(signedIn);
  const tracking = tracked && <Analytics gaId={analytics?.gaId} clarityId={analytics?.clarityId} />;
  if (minimal) return <LocaleProvider locale={locale}><LegalPolicyProvider policy={legal}><AnalyticsBoundary signedIn={signedIn}><main>{children}</main></AnalyticsBoundary>{tracking}</LegalPolicyProvider></LocaleProvider>;
  return <LocaleProvider locale={locale}><LegalPolicyProvider policy={legal}><AnalyticsBoundary signedIn={signedIn}><Header context={context} /><main>{children}</main><Footer analyticsEnabled={tracked && Boolean(analytics?.gaId || analytics?.clarityId)} /></AnalyticsBoundary>{tracking}</LegalPolicyProvider></LocaleProvider>;
}
