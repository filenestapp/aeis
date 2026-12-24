"use client";

import Link from "next/link";
import { resetAnalyticsConsent } from "@/components/analytics";
import { useLegalPolicy } from "@/components/legal-provider";
import { useLocale } from "@/components/locale-provider";
import { getFooterContent } from "@/lib/footer-content";
import { getLegalContent } from "@/lib/legal-content";
import { localizedPath } from "@/lib/locale";

export function Footer({ analyticsEnabled = false }: Readonly<{ analyticsEnabled?: boolean }>) {
  const locale = useLocale();
  const content = getFooterContent(locale);
  const legal = getLegalContent(locale);
  const { published } = useLegalPolicy();
  return <footer className="site-footer"><div className="container footer-grid">
    <div><h2 className="serif">{content.brand}</h2><p>{content.description}</p></div>
    <div><h3>{content.stages}</h3><div className="footer-links"><Link href={localizedPath(locale, "/guides/p1-registration")}>{content.p1}</Link><Link href={localizedPath(locale, "/guides/psle-cutoff")}>{content.psle}</Link><Link href={localizedPath(locale, "/guides/aeis")}>AEIS</Link><Link href={localizedPath(locale, "/guides/dsa")}>DSA</Link><Link href={localizedPath(locale, "/schools?level=university")}>{content.university}</Link></div></div>
    <div><h3>{content.more}</h3><div className="footer-links"><Link href={localizedPath(locale, "/knowledge")}>{content.knowledge}</Link><Link href={localizedPath(locale, "/news")}>{content.news}</Link><Link href={localizedPath(locale, "/calendar")}>{content.calendar}</Link><Link href={localizedPath(locale, "/methodology")}>{content.methodology}</Link>{published && <><Link href={localizedPath(locale, "/privacy")}>{legal.privacy.title}</Link><Link href={localizedPath(locale, "/terms")}>{legal.terms.title}</Link></>}<Link href="/sitemap.xml">Sitemap</Link>{analyticsEnabled && <button type="button" className="footer-link-button" onClick={resetAnalyticsConsent}>{locale === "en-SG" ? "Analytics settings" : "访问统计设置"}</button>}</div></div>
  </div><div className="footer-bottom"><div className="container">{content.disclaimer}</div></div></footer>;
}
