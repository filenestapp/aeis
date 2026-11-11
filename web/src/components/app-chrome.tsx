"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@/components/analytics";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import type { CurrentContext } from "@/lib/auth-session";
import { LocaleProvider } from "@/components/locale-provider";
import { withoutLocale, type Locale } from "@/lib/locale";

export function AppChrome({ children, context, locale, analytics }: Readonly<{ children: React.ReactNode; context?: CurrentContext; locale: Locale; analytics?: { gaId?: string; clarityId?: string } }>) {
  const pathname = usePathname();
  const appPathname = withoutLocale(pathname);
  const privateRoutes = ["/plan", "/account", "/onboarding", "/learn", "/timeline", "/invite", "/question-bank"];
  const minimal = appPathname === "/login" || appPathname === "/register" || appPathname.startsWith("/auth/") || privateRoutes.some((route) => appPathname === route || appPathname.startsWith(`${route}/`));
  const tracking = <Analytics gaId={analytics?.gaId} clarityId={analytics?.clarityId} />;
  if (minimal) return <LocaleProvider locale={locale}><main>{children}</main>{tracking}</LocaleProvider>;
  return <LocaleProvider locale={locale}><Header context={context} /><main>{children}</main><Footer analyticsEnabled={Boolean(analytics?.gaId || analytics?.clarityId)} />{tracking}</LocaleProvider>;
}
