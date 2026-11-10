import type { Metadata, Viewport } from "next";
import { AppChrome } from "@/components/app-chrome";
import { JsonLd } from "@/components/json-ld";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getRequestLocale } from "@/lib/request-locale";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getSiteMetadataContent(locale);
  const localePath = `/${locale}`;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${content.name}｜${content.title}`, template: `%s｜${content.name}` },
    description: content.description,
    applicationName: content.name,
    alternates: { canonical: localePath, languages: { "zh-SG": "/zh-SG", "en-SG": "/en-SG", "x-default": "/zh-SG" } },
    openGraph: { type: "website", locale: locale.replace("-", "_"), url: localePath, siteName: content.name, title: `${content.name}｜${content.socialTitle}`, description: content.socialDescription, images: [{ url: "/assets/family-journey.png", width: 560, height: 210, alt: content.imageAlt }] },
    twitter: { card: "summary_large_image", title: content.name, description: content.socialDescription, images: ["/assets/family-journey.png"] },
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
        <AppChrome context={context} locale={locale}>{children}</AppChrome>
      </body>
    </html>
  );
}
