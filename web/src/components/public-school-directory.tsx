"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Buildings, Check, GraduationCap, ListBullets, MapPin, MapTrifold, MagnifyingGlass, Scales, Sparkle, Student, X } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import type { School } from "@/lib/api";
import { track } from "@/lib/analytics";
import { cutoffSummaryLines, cutoffSummaryScale, formatCutoffSummary } from "@/lib/cutoff-summary";
import { schoolLabel } from "@/lib/school-labels";
import { getSchoolDirectoryContent } from "@/lib/school-directory-content";
import { localizedPath } from "@/lib/locale";
import styles from "./public-school-directory.module.css";

const filterIcons = {
  "": Sparkle,
  primary: BookOpen,
  secondary: Buildings,
  jc: GraduationCap,
  polytechnic: GraduationCap,
  university: Student,
  private: Buildings,
};

export type DirectoryView = "list" | "map";

function queryHref(locale: ReturnType<typeof useLocale>, query: string, level: string, next: { q?: string; level?: string; page?: number; view?: DirectoryView } = {}) {
  const params = new URLSearchParams();
  const nextQuery = next.q ?? query;
  const nextLevel = next.level ?? level;
  if (nextQuery) params.set("q", nextQuery);
  if (nextLevel) params.set("level", nextLevel);
  if (next.view === "map") params.set("view", "map");
  if (next.page && next.page > 1) params.set("page", String(next.page));
  const value = params.toString();
  return localizedPath(locale, value ? `/schools?${value}` : "/schools");
}

function compareHref(locale: ReturnType<typeof useLocale>, slugs: string[]) {
  const params = new URLSearchParams();
  slugs.forEach((slug) => params.append("school", slug));
  return localizedPath(locale, `/compare?${params.toString()}`);
}

export function PublicSchoolDirectory({ schools, total, query, level, page, limit, view = "list", mapSlot, mappedCount = 0 }: Readonly<{ schools: School[]; total: number; query: string; level: string; page: number; limit: number; view?: DirectoryView; mapSlot?: React.ReactNode; mappedCount?: number }>) {
  const locale = useLocale();
  const content = getSchoolDirectoryContent(locale);
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const visibleRange = total === 0 ? content.results.noMatches : content.results.range((page - 1) * limit + 1, Math.min(page * limit, total), total);
  const selectedSchools = useMemo(() => schools.filter((school) => compareSlugs.includes(school.slug)), [compareSlugs, schools]);

  function toggleCompare(slug: string) {
    if (!compareSlugs.includes(slug) && compareSlugs.length < 3) track("compare_add", { school: slug, from: "directory" });
    setCompareSlugs((current) => current.includes(slug) ? current.filter((item) => item !== slug) : current.length < 3 ? [...current, slug] : current);
  }

  return <section className={styles.directory} aria-labelledby="directory-results-title">
    <div className={styles.searchPanel}>
      <form action={localizedPath(locale, "/schools")} method="get" className={styles.searchForm} role="search" onSubmit={(event) => { const value = new FormData(event.currentTarget).get("q"); track("school_search", { query: typeof value === "string" ? value.trim().slice(0, 60) : "", level }); }}>
        <label htmlFor="school-query">{content.search.label}</label>
        <div className={styles.searchInputRow}><span className={styles.inputWrap}><MagnifyingGlass size={19} weight="bold" aria-hidden="true" /><input id="school-query" name="q" type="search" defaultValue={query} placeholder={content.search.placeholder} /></span>{level && <input type="hidden" name="level" value={level} />}{view === "map" && <input type="hidden" name="view" value="map" />}<button type="submit">{content.search.submit} <ArrowRight size={17} /></button></div>
      </form>
      <div className={styles.stageFilters} aria-label={content.search.stageLabel}>
        {content.filters.map((filter) => { const Icon = filterIcons[filter.value as keyof typeof filterIcons] ?? Sparkle; const active = filter.value === level; return <Link href={queryHref(locale, query, level, { level: filter.value, page: 1, view })} className={active ? styles.stageActive : styles.stageButton} aria-current={active ? "page" : undefined} key={filter.value}><Icon size={17} weight="duotone" />{filter.label}</Link>; })}
      </div>
    </div>

    <div className={styles.directoryLayout}>
      <div className={styles.resultsColumn}>
        <div className={styles.resultsHeading}><div><p className="eyebrow">{content.results.eyebrow}</p><h2 id="directory-results-title">{level ? content.results.schoolsForLevel(content.levels[level] ?? level) : content.results.allSchools}</h2><p>{visibleRange}{query ? ` · ${content.results.queryMatch(query)}` : ""}</p></div><nav className={styles.viewToggle} aria-label={content.map.viewLabel}><Link href={queryHref(locale, query, level, { page, view: "list" })} aria-current={view === "list" ? "page" : undefined}><ListBullets size={16} weight="bold" />{content.map.list}</Link><Link href={queryHref(locale, query, level, { page, view: "map" })} aria-current={view === "map" ? "page" : undefined}><MapTrifold size={16} weight="bold" />{content.map.map}</Link></nav></div>

        {view === "map" && <div className={styles.mapView}>{mappedCount > 0 ? <><p className={styles.mapNote}>{content.map.coordinates(mappedCount)}</p>{mapSlot}</> : <p className={styles.mapNote}>{content.map.empty}</p>}</div>}

        {view === "map" ? null : schools.length > 0 ? <div className={styles.schoolList}>
          {schools.map((school) => {
            const isSelected = compareSlugs.includes(school.slug);
            const isDisabled = compareSlugs.length >= 3 && !isSelected;
            const reference = school.cutoffSummary
              ? <span className={styles.referenceLines} title={formatCutoffSummary(school.cutoffSummary)}><small>{cutoffSummaryScale(school.cutoffSummary)}</small>{cutoffSummaryLines(school.cutoffSummary).map((line) => <span key={line}>{line}</span>)}</span>
              : school.level === "primary" ? content.results.p1Reference : content.results.referenceUnavailable;
            const location = school.address || school.postalCode || content.results.pending;
            return <article className={styles.schoolCard} key={school.id}>
              <div className={styles.cardAccent} aria-hidden="true" />
              <div className={styles.cardBody}>
                <div className={styles.cardTop}><span>{content.levels[school.level] ?? school.level}</span>{school.ownershipType && <span>{schoolLabel(locale, "ownership", school.ownershipType)}</span>}</div>
                <h3><Link href={localizedPath(locale, `/schools/${school.slug}`)}>{school.name}</Link></h3>
                <div className={styles.metaChips}>{school.planningArea && <span><MapPin size={15} weight="duotone" />{school.planningArea}</span>}{school.gender && <span>{schoolLabel(locale, "gender", school.gender)}</span>}{school.integratedProgramme && <span>{content.results.facts.integratedProgramme}</span>}{school.sap && <span>{content.results.facts.sap}</span>}</div>
                <dl className={styles.facts}><div><dt>{content.results.facts.historicalReference}</dt><dd>{reference}</dd></div><div><dt>{content.results.facts.location}</dt><dd>{location}</dd></div></dl>
                <div className={styles.cardFooter}><Link href={localizedPath(locale, `/schools/${school.slug}`)} className={styles.detailLink}>{content.results.viewDetails} <ArrowRight size={16} /></Link><button type="button" className={isSelected ? styles.compareSelected : styles.compareButton} disabled={isDisabled} aria-pressed={isSelected} onClick={() => toggleCompare(school.slug)}>{isSelected ? <Check size={16} weight="bold" /> : <Scales size={16} weight="duotone" />}{isSelected ? content.results.addedToCompare : isDisabled ? content.results.comparisonFull : content.results.addToCompare}</button></div>
              </div>
            </article>;
          })}
        </div> : <div className={styles.emptyState}><Sparkle size={26} weight="duotone" /><div><h3>{content.results.empty.title}</h3><p>{content.results.empty.description}</p><div className={styles.emptyActions}><Link href={localizedPath(locale, "/schools")}>{content.results.empty.allSchools} <ArrowRight size={15} /></Link>{query && <Link href={queryHref(locale, query, level, { q: "", page: 1 })}>{content.results.empty.clearSearch} <X size={15} /></Link>}</div></div></div>}

        {total > limit && <nav className={styles.pagination} aria-label={content.results.pagination.label}><span>{content.results.pagination.page(page, Math.ceil(total / limit))}</span><div>{page > 1 && <Link href={queryHref(locale, query, level, { page: page - 1, view })}>{content.results.pagination.previous}</Link>}{page * limit < total && <Link href={queryHref(locale, query, level, { page: page + 1, view })}>{content.results.pagination.next}</Link>}</div></nav>}
      </div>

      <aside className={styles.conversionColumn}>
        <div className={styles.guideCard}><Sparkle size={23} weight="duotone" /><p className="eyebrow">{content.guide.eyebrow}</p><h2>{content.guide.title}</h2><p>{content.guide.description}</p><ul>{content.guide.benefits.map((benefit) => <li key={benefit}><Check size={16} weight="bold" />{benefit}</li>)}</ul><Link href={localizedPath(locale, "/login")} className={styles.guideCta}>{content.guide.create} <ArrowRight size={17} /></Link><small>{content.guide.note}</small></div>
        <div className={styles.methodCard}><p className="eyebrow">{content.method.eyebrow}</p><h2>{content.method.title}</h2><p>{content.method.description}</p><Link href={localizedPath(locale, "/methodology")}>{content.method.link} <ArrowRight size={15} /></Link></div>
      </aside>
    </div>

    {selectedSchools.length > 0 && <div className={styles.compareBar} role="status"><div><Scales size={20} weight="duotone" /><span><strong>{content.compareBar.selected(selectedSchools.length)}</strong><small>{content.compareBar.notice}</small></span></div><div className={styles.compareBarActions}><button type="button" onClick={() => setCompareSlugs([])}>{content.compareBar.clear}</button><Link href={compareHref(locale, compareSlugs)}>{content.compareBar.view} <ArrowRight size={16} /></Link></div></div>}
  </section>;
}
