import type { Metadata, Viewport } from "next";
import { AppChrome } from "@/components/app-chrome";
import { JsonLd } from "@/components/json-ld";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME}｜新加坡学校、P1、AEIS、DSA 与大学升学数据`, template: `%s｜${SITE_NAME}` },
  description: "面向新加坡本地与国际家庭的学校和升学数据平台，提供 P1 Registration、AEIS、PSLE COP、DSA、CCA、Poly 与大学 IGP、学费及升学路径。",
  applicationName: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "zh_SG",
    url: "/",
    siteName: SITE_NAME,
    title: `${SITE_NAME}｜从孩子的阶段出发，找到下一步`,
    description: "新加坡学校与升学规划数据。",
    images: [{ url: "/assets/family-journey.png", width: 560, height: 210, alt: "新加坡家庭共同规划升学路径" }],
  },
  twitter: { card: "summary_large_image", title: SITE_NAME, description: "新加坡学校与升学数据平台", images: ["/assets/family-journey.png"] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fcfaf5", colorScheme: "light" };

const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/assets/brand-mark.png`,
  description: "新加坡学校与升学信息平台。",
};

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  url: SITE_URL,
  name: SITE_NAME,
  inLanguage: "zh-SG",
  publisher: { "@id": `${SITE_URL}/#organization` },
  potentialAction: { "@type": "SearchAction", target: `${SITE_URL}/schools?q={search_term_string}`, "query-input": "required name=search_term_string" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-SG" data-scroll-behavior="smooth">
      <body>
        <JsonLd data={[organization, website]} />
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
