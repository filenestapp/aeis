import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { OneMapPanel } from "@/components/one-map-loader";
import { PublicSchoolDirectory } from "@/components/public-school-directory";
import { getSchoolList } from "@/lib/api";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { getSchoolDirectoryContent } from "@/lib/school-directory-content";
import { SITE_URL } from "@/lib/site";
import styles from "./schools.module.css";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getSchoolDirectoryContent(locale);
  return { title: content.metadata.title, description: content.metadata.description, alternates: localeAlternates(locale, "/schools") };
}

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ q?: string; level?: string; page?: string }> }) {
  const [locale, params] = await Promise.all([getRequestLocale(), searchParams]);
  const content = getSchoolDirectoryContent(locale);
  const level = params.level || "";
  const query = params.q || "";
  const page = Math.max(1, Number(params.page) || 1);
  const limit = 24;
  const result = await getSchoolList({ level, q: query, limit, offset: (page - 1) * limit });
  const schools = result.data;
  const total = result.meta.total;
  const mapMarkers = schools.flatMap((school) => school.latitude !== undefined && school.longitude !== undefined && school.latitude >= 1.1 && school.latitude <= 1.5 && school.longitude >= 103.5 && school.longitude <= 104.2 ? [{ id: String(school.id), latitude: school.latitude, longitude: school.longitude, title: school.name, level: school.level, subtitle: [school.planningArea, school.address].filter(Boolean).join(" · "), href: localizedPath(locale, `/schools/${school.slug}`) }] : []);
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: content.results.eyebrow, inLanguage: locale, numberOfItems: schools.length, itemListElement: schools.map((school, index) => ({ "@type": "ListItem", position: index + 1, url: `${SITE_URL}/${locale}/schools/${school.slug}`, name: school.name })) };

  return <div className="container content-page">
    <JsonLd data={itemList} />
    <nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{content.breadcrumb.home}</Link><span>›</span><span>{content.breadcrumb.schools}</span></nav>
    <header className={styles.hero}>
      <div><p className="eyebrow">SINGAPORE SCHOOL FINDER</p><h1>{content.hero.title}</h1><p>{content.hero.description}</p></div>
      <Link href={localizedPath(locale, "/compare")} className={styles.heroLink}>{content.hero.compare} <span>→</span></Link>
    </header>
    {mapMarkers.length > 0 && <details className={styles.mapDisclosure} open>
      <summary>{content.map.summary} <span>{content.map.coordinates(mapMarkers.length)}</span></summary>
      <OneMapPanel markers={mapMarkers} />
    </details>}
    <PublicSchoolDirectory schools={schools} total={total} query={query} level={level} page={page} limit={limit} />
  </div>;
}
