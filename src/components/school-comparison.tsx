"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle, MapPin, Scales, SlidersHorizontal, Sparkle, WarningCircle } from "@phosphor-icons/react";
import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";
import type { SchoolDetail } from "@/lib/api";
import { SaveComparisonButton } from "@/components/save-comparison-button";
import { StudentComparisonContext } from "@/components/student-comparison-context";
import styles from "./school-comparison.module.css";

const levelNames: Record<string, string> = { primary: "小学", secondary: "中学", jc: "JC", polytechnic: "Poly", university: "大学", mixed: "混合学段" };

function display(value: unknown) {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "有" : "无";
  return String(value);
}

function latestYear(values: Array<number | string>) {
  if (!values.length) return undefined;
  return [...values].sort((a, b) => Number(b) - Number(a))[0];
}

function latestCutoff(school: SchoolDetail) {
  return [...school.cutoffs].sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0];
}

function row(label: string, values: ReactNode[], activeIndex: number) {
  return <div className={styles.row} key={label}><div className={styles.rowLabel}>{label}</div>{values.map((value, index) => <div className={`${styles.value} ${index !== activeIndex ? styles.mobileHidden : ""}`} key={`${label}-${index}`}>{value}</div>)}</div>;
}

export function SchoolComparison({ schools }: Readonly<{ schools: SchoolDetail[] }>) {
  const [activeIndex, setActiveIndex] = useState(0);

  if (schools.length < 2) return <section className={styles.empty} aria-live="polite"><div><p className="eyebrow">02 · COMPARE</p><h2>先选择至少两所学校</h2><p>并列比较才有意义。你可以先选一所，再从第二个下拉框加入另一所学校。</p><Link href="/schools" className={styles.emptyLink}>返回找学校 <ArrowRight size={15} /></Link></div><span>已选 {schools.length} / 3</span></section>;

  const columns = schools.map((school) => school.data);
  const compareStyle = { "--compare-count": schools.length } as CSSProperties;
  const cutoffValues = schools.map((school) => {
    const cutoff = latestCutoff(school);
    return cutoff ? `${cutoff.scoreSystem} ${cutoff.rawValue || `${cutoff.scoreLow ?? "—"} – ${cutoff.scoreHigh ?? "—"}`} · ${cutoff.academicYear}` : "—";
  });
  const rows: Array<[string, ReactNode[]]> = [
    ["教育阶段", columns.map((school) => levelNames[school.level] ?? school.level)],
    ["地区", columns.map((school) => display(school.planningArea))],
    ["学校类型", columns.map((school) => display(school.ownershipType))],
    ["性别", columns.map((school) => display(school.gender))],
    ["邮编", columns.map((school) => display(school.postalCode))],
    ["SAP", columns.map((school) => display(school.sap))],
    ["Autonomous", columns.map((school) => display(school.autonomous))],
    ["Integrated Programme", columns.map((school) => display(school.integratedProgramme))],
    ["最新录取参考", cutoffValues],
    ["P1 数据记录", schools.map((school) => school.p1Registration.length ? `${school.p1Registration.length} 条 · ${latestYear(school.p1Registration.map((item) => item.year))}` : "—")],
    ["CCA 排名记录", schools.map((school) => school.ccaRankings.length ? `${school.ccaRankings.length} 条 · ${latestYear(school.ccaRankings.map((item) => item.rankingYear))}` : "—")],
    ["当前 CCA", schools.map((school) => school.currentCCAs.length ? `${school.currentCCAs.length} 项` : "—")],
    ["PSLE 学业表现", schools.map((school) => school.performanceInsights.length ? `${school.performanceInsights.length} 年` : "—")],
  ];

  return <section className={styles.comparison} aria-labelledby="comparison-title">
    <div className={styles.heading}><div><p className="eyebrow">02 · COMPARE</p><h2 id="comparison-title">并列结果</h2><p>先看共同字段，再打开学校详情核对历年数据；缺失信息保留为空，不推断学校优劣。</p></div><div className={styles.headingActions}><span><Scales size={15} />{schools.length} 所学校</span><SaveComparisonButton schoolSlugs={schools.map((school) => school.data.slug)} /></div></div>
    <div className={styles.compareNotice}><Sparkle size={18} weight="duotone" /><p><strong>公开比较的作用</strong><span>把差异放在同一口径下看；保存比较、学生适配和提醒功能会在登录后继续。</span></p></div>
    <div className={styles.mobileTabs} role="tablist" aria-label="选择要查看的学校"><span><SlidersHorizontal size={15} />移动端逐校查看</span>{schools.map((school, index) => <button type="button" role="tab" aria-label={school.data.name} aria-selected={activeIndex === index} className={activeIndex === index ? styles.mobileTabActive : styles.mobileTab} onClick={() => setActiveIndex(index)} key={school.data.slug}>学校 {index + 1}</button>)}</div>
    <div className={styles.table} style={compareStyle}>
      <div className={`${styles.row} ${styles.schoolRow}`}><div className={styles.rowLabel}>学校</div>{schools.map((school, index) => <div className={`${styles.value} ${index !== activeIndex ? styles.mobileHidden : ""}`} key={school.data.slug}><Link href={`/schools/${school.data.slug}`}><strong>{school.data.name}</strong><small><MapPin size={13} />{school.data.planningArea || "查看位置"}</small><small>查看完整资料 <ArrowRight size={13} /></small></Link></div>)}</div>
      {rows.map(([label, values]) => row(label, values, activeIndex))}
    </div>
    <div className={styles.legend}><span><CheckCircle size={16} />有记录 = 可以继续核对</span><span><WarningCircle size={16} />“—” = 当前没有足够公开资料</span></div>
    <p className={styles.note}>比较页用于整理决策，不构成录取保证；历年截分、P1 与竞赛数据的口径和年份仍需打开学校详情核对。</p>
    <StudentComparisonContext schools={schools} />
  </section>;
}
