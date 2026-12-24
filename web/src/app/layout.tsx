import type { Metadata, Viewport } from "next";
import { AppChrome } from "@/components/app-chrome";
import { JsonLd } from "@/components/json-ld";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveLegalPolicy } from "@/lib/legal-policy";
import { getRequestLocale } from "@/lib/request-locale";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";
import { SITE_URL } from "@/lib/site";
import "./globals.css";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getSiteMetadataContent(locale);
  const localePath = `/${locale}`;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${content.name}｜${content.title}`, template: `%s｜${content.name}` },
    description: content.description,
    applicationName: content.name,
    alternates: localeAlternates(locale, "/"),
    openGraph: { type: "website", locale: locale.replace("-", "_"), url: localePath, siteName: content.name, title: `${content.name}｜${content.socialTitle}`, description: content.socialDescription, images: [{ url: "/assets/og-default.jpg", width: 1200, height: 630, alt: content.imageAlt }] },
    twitter: { card: "summary_large_image", title: content.name, description: content.socialDescription, images: ["/assets/og-default.jpg"] },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fcfaf5", colorScheme: "light" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getRequestLocale();
  const content = getSiteMetadataContent(locale);
  const resolution = await resolveCurrentContext();
  const context = resolution.state === "authenticated" ? resolution.context : undefined;
  const organization = { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: content.name, url: SITE_URL, logo: `${SITE_URL}/assets/brand-mark.png`, description: content.organizationDescription };
  const website = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/${locale}`, name: content.name, inLanguage: locale, publisher: { "@id": `${SITE_URL}/#organization` }, potentialAction: { "@type": "SearchAction", target: `${SITE_URL}/${locale}/schools?q={search_term_string}`, "query-input": "required name=search_term_string" } };
  return (
    <html lang={locale} data-scroll-behavior="smooth">
      <body>
        <JsonLd data={[organization, website]} />
        <AppChrome context={context} signedIn={resolution.state !== "unauthenticated"} locale={locale} legal={resolveLegalPolicy()} analytics={{ gaId: process.env.GA_MEASUREMENT_ID, clarityId: process.env.CLARITY_PROJECT_ID }}>{children}</AppChrome>
      </body>
    </html>
  );
}
