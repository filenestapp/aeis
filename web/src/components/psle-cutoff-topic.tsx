"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Cutoff, PSLECutoffRecord } from "@/lib/api";
import { buildSecondaryCutoffAssessment, type SecondaryCutoffAssessment, type SecondaryCutoffTrend } from "@/lib/secondary-cutoff-assessment";
import { psleCutoffContent } from "@/lib/psle-cutoff-content.zh-SG";
import styles from "./psle-cutoff-topic.module.css";

type DataMode = "all" | "comparable" | "posting";

function isPostingRow(row: PSLECutoffRecord): boolean {
  return row.scoreSystem === "PSLE_AL_OR_PROFILE" || row.stream.startsWith("PG") || (Number(row.year) >= 2026 && row.stream === "IP");
}

function isComparableRow(row: PSLECutoffRecord): boolean {
  return row.scoreSystem === "PSLE_AL" && Number(row.year) <= 2025 && !isPostingRow(row);
}

function toCutoff(row: PSLECutoffRecord): Cutoff {
  return {
    academicYear: row.year,
    stage: "secondary",
    programme: "Secondary school admission",
    stream: row.stream,
    affiliation: row.affiliation,
    scoreSystem: row.scoreSystem,
    scoreLow: row.scoreLow,
    scoreHigh: row.scoreHigh,
    rawValue: row.rawValue,
  };
}

function formatRange(row: PSLECutoffRecord): string {
  const low = row.scoreLow;
  const high = row.scoreHigh;
  if (low !== undefined && high !== undefined) {
    return low === high ? psleCutoffContent.data.singleValue(low) : psleCutoffContent.data.rangeValue(low, high);
  }
  if (low !== undefined) return psleCutoffContent.data.singleValue(low);
  if (high !== undefined) return psleCutoffContent.data.singleValue(high);
  return row.rawValue || "—";
}

function trendLabel(trend: SecondaryCutoffTrend | undefined): string {
  if (!trend) return psleCutoffContent.trends.insufficient;
  return psleCutoffContent.trends[trend];
}

function trendTone(trend: SecondaryCutoffTrend | undefined): string {
  if (trend === "tightening") return styles.tightening;
  if (trend === "loosening") return styles.loosening;
  if (trend === "stable") return styles.stable;
  return styles.neutral;
}

function buildSchoolAssessments(rows: PSLECutoffRecord[]): Map<number, SecondaryCutoffAssessment | undefined> {
  const grouped = new Map<number, PSLECutoffRecord[]>();
  rows.filter(isComparableRow).forEach((row) => {
    const current = grouped.get(row.schoolId) || [];
    current.push(row);
    grouped.set(row.schoolId, current);
  });
  return new Map([...grouped.entries()].map(([schoolId, schoolRows]) => [schoolId, buildSecondaryCutoffAssessment(schoolRows.map(toCutoff))]));
}

export function PSLECutoffTopic({ rows }: { rows: PSLECutoffRecord[] }) {
  const years = useMemo(() => [...new Set(rows.map((row) => Number(row.year)))].sort((left, right) => right - left), [rows]);
  const latestYear = years[0];
  const [selectedYear, setSelectedYear] = useState("recent");
  const [selectedMode, setSelectedMode] = useState<DataMode>("all");
  const [query, setQuery] = useState("");
  const assessments = useMemo(() => buildSchoolAssessments(rows), [rows]);
  const comparableRows = rows.filter(isComparableRow);
  const postingRows = rows.filter(isPostingRow);
  const schoolCount = new Set(rows.map((row) => row.schoolId)).size;
  const comparableSchoolCount = new Set(comparableRows.map((row) => row.schoolId)).size;
  const activeRows = rows.filter((row) => {
    const year = Number(row.year);
    const normalizedQuery = query.trim().toLowerCase();
    const matchesYear = selectedYear === "recent" ? year >= (latestYear ? latestYear - 3 : 0) : selectedYear === "all" || year === Number(selectedYear);
    const matchesMode = selectedMode === "all" || (selectedMode === "posting" ? isPostingRow(row) : isComparableRow(row));
    const matchesQuery = !normalizedQuery || `${row.schoolName} ${row.planningArea || ""} ${row.stream}`.toLowerCase().includes(normalizedQuery);
    return matchesYear && matchesMode && matchesQuery;
  });
  const trendCounts = useMemo(() => {
    const values = [...assessments.values()].filter((assessment): assessment is SecondaryCutoffAssessment => Boolean(assessment));
    return {
      tightening: values.filter((assessment) => assessment.trend === "tightening").length,
      stable: values.filter((assessment) => assessment.trend === "stable").length,
      loosening: values.filter((assessment) => assessment.trend === "loosening").length,
    };
  }, [assessments]);

  return <main className={styles.topic}>
    <header className={styles.hero}>
      <div className={styles.heroCopy}>
        <p className="eyebrow">{psleCutoffContent.eyebrow}</p>
        <h1>{psleCutoffContent.title}</h1>
        <p>{psleCutoffContent.description}</p>
      </div>
      <div className={styles.localDataCard}>
        <span>{psleCutoffContent.localDataLabel}</span>
        <strong>{latestYear ? `${latestYear} 年已整理` : "数据整理中"}</strong>
        <small>{psleCutoffContent.localDataBody}</small>
      </div>
    </header>

    <nav className={styles.topicNav} aria-label="PSLE 截分点专题导航">
      {Object.entries(psleCutoffContent.navigation).map(([key, label]) => <a href={`#${key}`} key={key}>{label}</a>)}
    </nav>

    <section id="overview" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">START WITH THE SCALE</p><h2>{psleCutoffContent.overview.title}</h2><p>{psleCutoffContent.overview.body}</p></div><span className={styles.window}>{years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "暂无年份"}</span></div>
      <div className={styles.statGrid}>
        <article><span>{psleCutoffContent.overview.stats.score}</span><strong>{psleCutoffContent.overview.scoreValue}</strong><small>{psleCutoffContent.overview.scoreHint}</small></article>
        <article><span>{psleCutoffContent.overview.stats.comparable}</span><strong>{psleCutoffContent.overview.comparableValue}</strong><small>{comparableSchoolCount} 所学校有连续参考</small></article>
        <article><span>{psleCutoffContent.overview.stats.current}</span><strong>{psleCutoffContent.overview.currentValue}</strong><small>{postingRows.length} 条当前路径记录</small></article>
        <article><span>{psleCutoffContent.overview.stats.schools}</span><strong>{schoolCount || "—"}</strong><small>{rows.length} 条本地记录</small></article>
      </div>
    </section>

    <section id="rules" className={`${styles.section} ${styles.tintSection}`}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">READ THE DATA</p><h2>{psleCutoffContent.rules.title}</h2><p>{psleCutoffContent.rules.body}</p></div></div>
      <div className={styles.cardGrid}>{psleCutoffContent.rules.cards.map((card) => <article className={styles.infoCard} key={card.label}><span>{card.label}</span><h3>{card.title}</h3><p>{card.body}</p></article>)}</div>
      <p className={styles.note}>{psleCutoffContent.rules.note}</p>
    </section>

    <section id="trends" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">COMPARABLE HISTORY</p><h2>{psleCutoffContent.trends.title}</h2><p>{psleCutoffContent.trends.body}</p></div></div>
      <div className={styles.trendGrid}>
        <article><span>{psleCutoffContent.trends.tightening}</span><strong className={styles.tightening}>{trendCounts.tightening}</strong><small>可比历史显示 AL 中位点下降</small></article>
        <article><span>{psleCutoffContent.trends.stable}</span><strong className={styles.stable}>{trendCounts.stable}</strong><small>可比历史变化有限</small></article>
        <article><span>{psleCutoffContent.trends.loosening}</span><strong className={styles.loosening}>{trendCounts.loosening}</strong><small>可比历史显示 AL 中位点上升</small></article>
      </div>
      <p className={styles.note}>{psleCutoffContent.trends.trendHint} {psleCutoffContent.trends.note}</p>
    </section>

    <section id="data" className={`${styles.section} ${styles.dataSection}`}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">LOCAL SCHOOL DATA</p><h2>{psleCutoffContent.data.title}</h2><p>{psleCutoffContent.data.body}</p></div><span className={styles.window}>{psleCutoffContent.data.rowCount(activeRows.length)}</span></div>
      <div className={styles.filters}>
        <label>{psleCutoffContent.data.yearLabel}<select value={selectedYear} onChange={(event) => setSelectedYear(event.target.value)}><option value="recent">{psleCutoffContent.data.yearRecent}</option><option value="all">{psleCutoffContent.data.yearAll}</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label>{psleCutoffContent.data.modeLabel}<select value={selectedMode} onChange={(event) => setSelectedMode(event.target.value as DataMode)}><option value="all">{psleCutoffContent.data.modeAll}</option><option value="comparable">{psleCutoffContent.data.modeComparable}</option><option value="posting">{psleCutoffContent.data.modePosting}</option></select></label>
        <label className={styles.searchField}>{psleCutoffContent.data.searchLabel}<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={psleCutoffContent.data.searchPlaceholder} /></label>
        <span>{psleCutoffContent.data.rowCount(activeRows.length)}</span>
      </div>
      <div className={styles.tableWrap}><table><thead><tr><th>{psleCutoffContent.data.schoolLabel}</th><th>{psleCutoffContent.data.areaLabel}</th><th>{psleCutoffContent.data.yearLabel}</th><th>{psleCutoffContent.data.pathLabel}</th><th>{psleCutoffContent.data.affiliationLabel}</th><th>{psleCutoffContent.data.rangeLabel}</th><th>{psleCutoffContent.data.scaleLabel}</th><th>{psleCutoffContent.data.trendLabel}</th></tr></thead><tbody>{activeRows.map((row, index) => {
        const assessment = assessments.get(row.schoolId);
        const posting = isPostingRow(row);
        return <tr key={`${row.schoolId}-${row.year}-${row.stream}-${row.affiliation}-${row.scoreSystem}-${index}`}><td><Link href={`/schools/${row.schoolSlug}`}>{row.schoolName}</Link></td><td>{row.planningArea || "—"}</td><td>{row.year}</td><td><span className={styles.pathBadge}>{posting ? `${psleCutoffContent.data.postingPath} · ${row.stream || "—"}` : `${psleCutoffContent.data.legacyPath} · ${row.stream || "—"}`}</span></td><td>{row.affiliation === "affiliated" ? psleCutoffContent.data.affiliated : row.affiliation === "non-affiliated" ? psleCutoffContent.data.nonAffiliated : psleCutoffContent.data.allAffiliations}</td><td className={styles.range}>{formatRange(row)}</td><td>{row.scoreSystem === "PSLE_AL_OR_PROFILE" ? "范围参考" : "单点参考"}</td><td className={trendTone(posting ? undefined : assessment?.trend)}>{posting ? psleCutoffContent.data.noTrend : trendLabel(assessment?.trend)}</td></tr>;
      })}</tbody></table>{!activeRows.length && <p className={styles.empty}>{psleCutoffContent.data.noData}</p>}</div>
    </section>

    <section id="practices" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">DECISION PRACTICE</p><h2>{psleCutoffContent.practices.title}</h2><p>{psleCutoffContent.practices.body}</p></div></div>
      <div className={styles.practiceGrid}>{psleCutoffContent.practices.items.map((item, index) => <article className={styles.practiceCard} key={item.title}><span>0{index + 1}</span><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
      <p className={styles.disclaimer}>{psleCutoffContent.disclaimer}</p>
    </section>
  </main>;
}
