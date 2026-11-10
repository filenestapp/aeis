"use client";

import { useMemo } from "react";
import type { Cutoff } from "@/lib/api";
import { buildSecondaryCutoffAssessment, type SecondaryCutoffRange, type SecondaryCutoffTrend } from "@/lib/secondary-cutoff-assessment";
import { schoolCutoffContent } from "@/lib/school-cutoff-content.zh-SG";
import styles from "./school-secondary-cutoff-insights.module.css";

function formatALRange(range?: SecondaryCutoffRange, roundOutward = false): string {
  if (!range) return "—";
  const lowValue = roundOutward ? Math.floor(range.low) : range.low;
  const highValue = roundOutward ? Math.ceil(range.high) : range.high;
  const low = Number.isInteger(lowValue) ? String(lowValue) : lowValue.toFixed(1);
  const high = Number.isInteger(highValue) ? String(highValue) : highValue.toFixed(1);
  return low === high ? `AL ${low}` : `AL ${low}–${high}`;
}

function trendTone(trend: SecondaryCutoffTrend): string {
  if (trend === "tightening") return styles.tightening;
  if (trend === "loosening") return styles.loosening;
  if (trend === "stable") return styles.stable;
  return styles.neutral;
}

export function SchoolSecondaryCutoffInsights({ cutoffs }: { cutoffs: Cutoff[] }) {
  const assessment = useMemo(() => buildSecondaryCutoffAssessment(cutoffs), [cutoffs]);
  if (!assessment) return null;

  const firstYear = assessment.comparableYears[0];
  const lastYear = assessment.comparableYears.at(-1);
  const trendLabel = schoolCutoffContent.trend[assessment.trend];

  return <section className={styles.insights} aria-label={schoolCutoffContent.heading}>
    <div className={styles.heading}>
      <div>
        <p className="eyebrow">{schoolCutoffContent.eyebrow}</p>
        <h3>{schoolCutoffContent.heading}</h3>
        <p>{schoolCutoffContent.intro}</p>
      </div>
      <span className={styles.window}>{firstYear && lastYear ? `${firstYear}–${lastYear}` : "暂无年份"}</span>
    </div>

    <div className={styles.summaryGrid}>
      <article className={styles.summaryCard}>
        <span>{schoolCutoffContent.forecastLabel}</span>
        <strong>{formatALRange(assessment.forecast, true)}</strong>
        <small>{schoolCutoffContent.forecastHint(assessment.nextYear, firstYear, lastYear)}</small>
      </article>
      <article className={styles.summaryCard}>
        <span>{schoolCutoffContent.trendLabel}</span>
        <strong className={trendTone(assessment.trend)}>{trendLabel}</strong>
        <small>{schoolCutoffContent.trendExplanation[assessment.trend]} {schoolCutoffContent.trendHint(assessment.trendDelta)}</small>
      </article>
      <article className={styles.summaryCard}>
        <span>{schoolCutoffContent.observedLabel}</span>
        <strong>{formatALRange(assessment.observed)}</strong>
        <small>{schoolCutoffContent.observedHint}</small>
      </article>
      <article className={styles.summaryCard}>
        <span>{schoolCutoffContent.pathLabel}</span>
        <strong>{schoolCutoffContent.confidence[assessment.confidence]}</strong>
        <small>{schoolCutoffContent.pathHint(assessment.comparablePaths, assessment.comparableYears.length)}</small>
      </article>
    </div>

    {assessment.annual.length > 0 && <div className={styles.yearBlock}>
      <div className={styles.yearHeading}><h4>{schoolCutoffContent.yearlyLabel}</h4><span>{assessment.annual.length} 年</span></div>
      <div className={styles.yearRows}>{assessment.annual.map((row) => <div className={styles.yearRow} key={row.year}>
        <strong>{row.year}</strong>
        <span>{formatALRange(row)}</span>
        <small>{schoolCutoffContent.recordsLabel(row.records, row.paths)}</small>
      </div>)}</div>
    </div>}

    {assessment.excludedRecentYears.length > 0 && <p className={styles.note}>{schoolCutoffContent.excludedYears(assessment.excludedRecentYears)}</p>}
    <p className={styles.disclaimer}>{schoolCutoffContent.disclaimer}</p>
  </section>;
}
