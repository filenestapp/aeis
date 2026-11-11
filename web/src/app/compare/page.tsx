import type { Metadata } from "next";
import Link from "next/link";
import { Scales, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { FollowedSchoolList } from "@/components/followed-school-list";
import { JsonLd } from "@/components/json-ld";
import { SavedComparisonList } from "@/components/saved-comparison-list";
import { SchoolComparison } from "@/components/school-comparison";
import { getSchool, getSchoolList } from "@/lib/api";
import { getComparisonContent } from "@/lib/comparison-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { SITE_URL } from "@/lib/site";
import styles from "./compare.module.css";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getComparisonContent(locale);
  return { title: content.metadata.title, description: content.metadata.description, alternates: localeAlternates(locale, "/compare") };
}

function valuesFromQuery(value?: string | string[]) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.flatMap((item) => item.split(",")).map((item) => item.trim()).filter(Boolean))].slice(0, 3);
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ school?: string | string[]; q?: string }> }) {
  const [locale, params] = await Promise.all([getRequestLocale(), searchParams]);
  const content = getComparisonContent(locale);
  const selectedSlugs = valuesFromQuery(params.school);
  const query = params.q?.trim() ?? "";
  const [schoolList, selectedSchools] = await Promise.all([
    getSchoolList({ limit: 100, q: query }),
    Promise.all(selectedSlugs.map((slug) => getSchool(slug))),
  ]);
  const schools = selectedSchools.filter((school): school is NonNullable<typeof school> => Boolean(school));
  const optionSchools = [...schoolList.data, ...schools.map((school) => school.data)].filter((school, index, all) => all.findIndex((candidate) => candidate.slug === school.slug) === index);
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: content.breadcrumb.current, inLanguage: locale, numberOfItems: schools.length, itemListElement: schools.map((school, index) => ({ "@type": "ListItem", position: index + 1, url: `${SITE_URL}/${locale}/schools/${school.data.slug}`, name: school.data.name })) };

  return <div className="container content-page">
    <JsonLd data={itemList} />
    <nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{content.breadcrumb.home}</Link><span>›</span><Link href={localizedPath(locale, "/schools")}>{content.breadcrumb.schools}</Link><span>›</span><span>{content.breadcrumb.current}</span></nav>
    <header className={styles.hero}>
      <div><p className="eyebrow">{content.hero.eyebrow}</p><h1>{content.hero.title}</h1><p>{content.hero.description}</p><div className={styles.heroActions}><Link href={localizedPath(locale, "/schools")}>{content.hero.browseSchools} <span>→</span></Link><span><Sparkle size={16} />{content.hero.publicNoSignIn}</span></div></div>
      <div className={styles.heroNote}><Scales size={30} weight="duotone" /><strong>{content.hero.noteTitle}</strong><small>{content.hero.noteDescription}</small></div>
    </header>

    <section className={styles.selectorCard} aria-labelledby="compare-selector-title">
      <div className={styles.selectorIntro}><p className="eyebrow">{content.selector.eyebrow}</p><h2 id="compare-selector-title">{content.selector.title}</h2><p>{content.selector.description}</p><div className={styles.selectionProgress}><span className={schools.length >= 1 ? styles.progressDotActive : styles.progressDot} /><span className={schools.length >= 2 ? styles.progressDotActive : styles.progressDot} /><span className={schools.length >= 3 ? styles.progressDotActive : styles.progressDot} /><small>{content.selector.selected(schools.length)}</small></div></div>
      <form className={styles.selectorForm} action={localizedPath(locale, "/compare")} method="get">
        <label className={styles.searchLabel}>{content.selector.searchLabel}<input name="q" defaultValue={query} placeholder={content.selector.searchPlaceholder} /></label>
        {[0, 1, 2].map((index) => <label key={index}>{content.selector.schoolLabel(index + 1)}<select name="school" defaultValue={selectedSlugs[index] ?? ""}><option value="">{index < 2 ? content.selector.chooseSchool : content.selector.optionalSchool}</option>{optionSchools.map((school) => <option value={school.slug} key={school.slug}>{school.name}</option>)}</select></label>)}
        <button type="submit">{content.selector.submit} <Scales size={16} /></button>
      </form>
    </section>

    <SchoolComparison schools={schools} />
    <FollowedSchoolList />
    <SavedComparisonList />
  </div>;
}
