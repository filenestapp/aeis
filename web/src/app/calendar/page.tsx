import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarBlank, Check, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { JsonLd } from "@/components/json-ld";
import { PublicAcademicTimeline } from "@/components/public-academic-timeline";
import { getCalendar } from "@/lib/api";
import { getCalendarContent } from "@/lib/calendar-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { getSiteName, SITE_URL } from "@/lib/site";
import styles from "./calendar.module.css";
import { defaultShareImages, localeAlternates } from "@/lib/seo";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getCalendarContent(locale);
  return { title: content.metadata.title, description: content.metadata.description, alternates: localeAlternates(locale, "/calendar"), openGraph: { images: defaultShareImages(getSiteMetadataContent(locale).imageAlt), title: `${content.metadata.title}｜${getSiteName(locale)}`, description: content.metadata.socialDescription, url: `/${locale}/calendar` } };
}

type Props = { searchParams: Promise<{ year?: string }> };

export default async function CalendarPage({ searchParams }: Props) {
  const [locale, params] = await Promise.all([getRequestLocale(), searchParams]);
  const content = getCalendarContent(locale);
  const requested = Number(params.year);
  const year = Number.isInteger(requested) && requested >= 2020 && requested <= 2030 ? requested : new Date().getFullYear();
  const events = await getCalendar(year);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const structuredData = [
    { "@context": "https://schema.org", "@type": "WebPage", name: content.breadcrumb.current, description: content.metadata.description, url: `${SITE_URL}/${locale}/calendar`, inLanguage: locale, isPartOf: { "@type": "WebSite", name: getSiteName(locale), url: SITE_URL } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: content.breadcrumb.home, item: `${SITE_URL}/${locale}` }, { "@type": "ListItem", position: 2, name: content.breadcrumb.current, item: `${SITE_URL}/${locale}/calendar` }] },
    { "@context": "https://schema.org", "@type": "ItemList", name: content.hero.eventCount(events.length, year), numberOfItems: events.length, itemListElement: events.slice(0, 50).map((event, index) => ({ "@type": "ListItem", position: index + 1, name: event.title, item: `${SITE_URL}/${locale}/calendar?year=${year}#event-${event.id}` })) },
  ];

  return <div className={styles.page}>
    <JsonLd data={structuredData} />
    <div className="container">
      <nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{content.breadcrumb.home}</Link><span>›</span><span>{content.breadcrumb.current}</span></nav>
      <header className={styles.hero}>
        <div><p className="eyebrow">{content.hero.eyebrow}</p><h1>{content.hero.title}</h1><p>{content.hero.description}</p><div className={styles.heroActions}><Link href={localizedPath(locale, "/pathways")}>{content.hero.pathways} <ArrowRight size={16} /></Link><Link href={localizedPath(locale, "/schools")}>{content.hero.schools} <ArrowRight size={16} /></Link><span><Sparkle size={16} />{content.hero.noSignIn}</span></div></div>
        <aside className={styles.heroNote}><CalendarBlank size={29} weight="duotone" /><strong>{content.hero.eventCount(events.length, year)}</strong><small>{content.hero.eventNote}</small></aside>
      </header>
    </div>
    <div className="container"><PublicAcademicTimeline events={events} year={year} today={today} /></div>
    <div className="container"><section className={styles.trustStrip}><Check size={20} weight="bold" /><div><strong>{content.trust.title}</strong><span>{content.trust.description}</span></div><Link href={localizedPath(locale, `/login?next=${encodeURIComponent(`/calendar?year=${year}`)}`)}>{content.trust.signIn} <ArrowRight size={15} /></Link></section></div>
  </div>;
}
