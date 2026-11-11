"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle, MapPin, Scales, SlidersHorizontal, Sparkle, WarningCircle } from "@phosphor-icons/react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { useLocale } from "@/components/locale-provider";
import type { SchoolDetail } from "@/lib/api";
import { cutoffSummaryLines, cutoffSummaryNote, cutoffSummaryScale } from "@/lib/cutoff-summary";
import { schoolLabel } from "@/lib/school-labels";
import { getComparisonContent, type ComparisonContent } from "@/lib/comparison-content";
import { localizedPath } from "@/lib/locale";
import { SaveComparisonButton } from "@/components/save-comparison-button";
import { StudentComparisonContext } from "@/components/student-comparison-context";
import styles from "./school-comparison.module.css";

function display(value: unknown, content: ComparisonContent) {
  if (value === undefined || value === null || value === "") return content.comparison.unavailable;
  if (typeof value === "boolean") return value ? content.comparison.yes : content.comparison.no;
  return String(value);
}

function latestYear(values: Array<number | string>) {
  if (!values.length) return undefined;
  return [...values].sort((a, b) => Number(b) - Number(a))[0];
}

function row(label: string, values: ReactNode[], activeIndex: number) {
  return <div className={styles.row} key={label}><div className={styles.rowLabel}>{label}</div>{values.map((value, index) => <div className={`${styles.value} ${index !== activeIndex ? styles.mobileHidden : ""}`} key={`${label}-${index}`}>{value}</div>)}</div>;
}

export function SchoolComparison({ schools }: Readonly<{ schools: SchoolDetail[] }>) {
  const locale = useLocale();
  const content = getComparisonContent(locale);
  const [activeIndex, setActiveIndex] = useState(0);
  const comparedSlugs = schools.map((school) => school.data.slug).join(",");
  useEffect(() => {
    if (comparedSlugs.includes(",")) track("compare_view", { schools: comparedSlugs });
  }, [comparedSlugs]);

  if (schools.length < 2) return <section className={styles.empty} aria-live="polite"><div><p className="eyebrow">02 · COMPARE</p><h2>{content.comparison.emptyTitle}</h2><p>{content.comparison.emptyDescription}</p><Link href={localizedPath(locale, "/schools")} className={styles.emptyLink}>{content.comparison.returnToSchools} <ArrowRight size={15} /></Link></div><span>{content.comparison.selected(schools.length)}</span></section>;

  const columns = schools.map((school) => school.data);
  const compareStyle = { "--compare-count": schools.length } as CSSProperties;
  const cutoffValues = schools.map((school) => school.data.cutoffSummary
    ? <span key={school.data.slug} className={styles.cutoffLines} title={cutoffSummaryNote(locale)}><small>{cutoffSummaryScale(school.data.cutoffSummary)}</small>{cutoffSummaryLines(school.data.cutoffSummary).map((line) => <span key={line}>{line}</span>)}</span>
    : content.comparison.cutoff.unavailable);
  const highlights = (school: SchoolDetail) => {
    const items = [
      school.data.integratedProgramme && content.comparison.rows.integratedProgramme,
      school.data.sap && content.comparison.rows.sap,
      school.data.autonomous && content.comparison.rows.autonomous,
      ...Array.from(new Set(school.programmes.map((item) => item.category.toUpperCase()).filter((category) => category === "ALP" || category === "LLP"))),
    ].filter(Boolean);
    return items.length ? items.join(" · ") : content.comparison.rows.standardCurriculum;
  };
  const ccaSummary = (school: SchoolDetail) => {
    if (!school.currentCCAs.length) return content.comparison.unavailable;
    const groups = new Map<string, number>();
    school.currentCCAs.forEach((item) => { const key = schoolLabel(locale, "ccaGroup", item.grouping) ?? item.grouping; groups.set(key, (groups.get(key) ?? 0) + 1); });
    return <span className={styles.cutoffLines}><strong>{content.comparison.itemCount(school.currentCCAs.length)}</strong><small>{[...groups].sort((a, b) => b[1] - a[1]).map(([group, count]) => `${group} ${count}`).join(" · ")}</small></span>;
  };
  const isPrimary = columns.every((school) => school.level === "primary");
  const groups: Array<[string, Array<[string, ReactNode[]]>]> = [
    [content.comparison.groups.admission, [
      ...(isPrimary ? [] : [[content.comparison.rows.latestAdmissionReference, cutoffValues] as [string, ReactNode[]]]),
      ...(schools.some((school) => school.p1Registration.length) ? [[content.comparison.rows.p1Records, schools.map((school) => school.p1Registration.length ? content.comparison.recordCount(school.p1Registration.length, latestYear(school.p1Registration.map((item) => item.year)) ?? "") : content.comparison.unavailable)] as [string, ReactNode[]]] : []),
    ]],
    [content.comparison.groups.location, [
      [content.comparison.rows.area, columns.map((school) => display(school.planningArea, content))],
      [content.comparison.rows.address, columns.map((school) => display(school.address || school.postalCode, content))],
    ]],
    [content.comparison.groups.profile, [
      [content.comparison.rows.educationStage, columns.map((school) => content.levels[school.level] ?? school.level)],
      [content.comparison.rows.schoolType, columns.map((school) => display(schoolLabel(locale, "ownership", school.ownershipType), content))],
      [content.comparison.rows.gender, columns.map((school) => display(schoolLabel(locale, "gender", school.gender), content))],
      [content.comparison.rows.session, columns.map((school) => display(schoolLabel(locale, "session", school.session), content))],
    ]],
    [content.comparison.groups.programmes, [
      [content.comparison.rows.highlights, schools.map(highlights)],
      [content.comparison.rows.currentCca, schools.map(ccaSummary)],
      [content.comparison.rows.ccaRankingRecords, schools.map((school) => school.ccaRankings.length ? content.comparison.recordCount(school.ccaRankings.length, latestYear(school.ccaRankings.map((item) => item.rankingYear)) ?? "") : content.comparison.unavailable)],
      [content.comparison.rows.pslePerformance, schools.map((school) => school.performanceInsights.length ? content.comparison.yearsCount(school.performanceInsights.length) : content.comparison.unavailable)],
    ]],
  ];

  return <section className={styles.comparison} aria-labelledby="comparison-title">
    <div className={styles.heading}><div><p className="eyebrow">02 · COMPARE</p><h2 id="comparison-title">{content.comparison.title}</h2><p>{content.comparison.description}</p></div><div className={styles.headingActions}><span><Scales size={15} />{content.comparison.schoolCount(schools.length)}</span><SaveComparisonButton schoolSlugs={schools.map((school) => school.data.slug)} /></div></div>
    <div className={styles.compareNotice}><Sparkle size={18} weight="duotone" /><p><strong>{content.comparison.publicPurposeTitle}</strong><span>{content.comparison.publicPurposeDescription}</span></p></div>
    <div className={styles.mobileTabs} role="tablist" aria-label={content.comparison.mobileTabsLabel}><span><SlidersHorizontal size={15} />{content.comparison.mobileTabsTitle}</span>{schools.map((school, index) => <button type="button" role="tab" aria-label={school.data.name} aria-selected={activeIndex === index} className={activeIndex === index ? styles.mobileTabActive : styles.mobileTab} onClick={() => setActiveIndex(index)} key={school.data.slug}>{content.comparison.schoolTab(index + 1)}</button>)}</div>
    <div className={styles.table} style={compareStyle}>
      <div className={`${styles.row} ${styles.schoolRow}`}><div className={styles.rowLabel}>{content.comparison.school}</div>{schools.map((school, index) => <div className={`${styles.value} ${index !== activeIndex ? styles.mobileHidden : ""}`} key={school.data.slug}><Link href={localizedPath(locale, `/schools/${school.data.slug}`)}><strong>{school.data.name}</strong><small><MapPin size={13} />{school.data.planningArea || content.comparison.locationFallback}</small><small>{content.comparison.viewDetails} <ArrowRight size={13} /></small></Link></div>)}</div>
      {groups.map(([title, rows]) => <div role="rowgroup" key={title}><div className={styles.groupRow}>{title}</div>{rows.map(([label, values]) => row(label, values, activeIndex))}</div>)}
    </div>
    <div className={styles.legend}><span><CheckCircle size={16} />{content.comparison.legendAvailable}</span><span><WarningCircle size={16} />{content.comparison.legendUnavailable}</span></div>
    <p className={styles.note}>{content.comparison.note}</p>
    <StudentComparisonContext schools={schools} />
  </section>;
}
