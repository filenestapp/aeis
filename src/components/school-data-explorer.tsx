"use client";

import { useMemo, useState } from "react";
import type { CCAOutcome, CCARanking, CurrentCCA, Cutoff, InstitutionStatistic, NSGEvent, P1Record, PerformanceInsight, SchoolProgramme } from "@/lib/api";
import { schoolContent } from "@/lib/school-content.zh-SG";
import styles from "./school-data-explorer.module.css";

type Props = {
  cutoffs: Cutoff[];
  p1Registration: P1Record[];
  ccaOutcomes: CCAOutcome[];
  ccaRankings: CCARanking[];
  currentCCAs: CurrentCCA[];
  programmes: SchoolProgramme[];
  nsgEvents: NSGEvent[];
  performanceInsights: PerformanceInsight[];
  institutionStatistics?: InstitutionStatistic[];
};

const unique = <T,>(values: T[]) => [...new Set(values.filter((value) => value !== "" && value !== undefined && value !== null))];
const label = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const number = (value?: number) => value === undefined ? "—" : value.toLocaleString();

function Empty({ children }: { children: React.ReactNode }) {
  return <p className={styles.empty}>{children}</p>;
}

export function SchoolDataExplorer({ cutoffs, p1Registration, ccaOutcomes, ccaRankings, currentCCAs, programmes, nsgEvents, performanceInsights = [], institutionStatistics = [] }: Props) {
  const [p1Year, setP1Year] = useState("all");
  const [p1Phase, setP1Phase] = useState("all");
  const [ccaGroup, setCcaGroup] = useState("all");
  const [outcomeYear, setOutcomeYear] = useState("all");
  const [outcomeCategory, setOutcomeCategory] = useState("all");
  const [eventYear, setEventYear] = useState("all");
  const [eventSport, setEventSport] = useState("all");
  const [cutoffYear, setCutoffYear] = useState("all");
  const [performanceYear, setPerformanceYear] = useState("all");
  const [institutionYear, setInstitutionYear] = useState("all");

  const p1Years = useMemo(() => unique(p1Registration.map((row) => String(row.year))).sort((a, b) => Number(b) - Number(a)), [p1Registration]);
  const p1Phases = useMemo(() => unique(p1Registration.map((row) => row.phase)).sort(), [p1Registration]);
  const visibleP1 = p1Registration.filter((row) => (p1Year === "all" || String(row.year) === p1Year) && (p1Phase === "all" || row.phase === p1Phase));
  const p1Trend = useMemo(() => p1Registration.filter((row) => row.phase === "1" && row.applicants !== undefined).sort((a, b) => a.year - b.year), [p1Registration]);
  const p1Maximum = Math.max(1, ...p1Trend.flatMap((row) => [row.applicants || 0, row.vacancy || 0]));

  const ccaGroups = useMemo(() => unique(currentCCAs.map((row) => row.grouping)).sort(), [currentCCAs]);
  const visibleCCAs = currentCCAs.filter((row) => ccaGroup === "all" || row.grouping === ccaGroup);
  const outcomeYears = useMemo(() => unique(ccaOutcomes.map((row) => String(row.year))).sort((a, b) => Number(b) - Number(a)), [ccaOutcomes]);
  const outcomeCategories = useMemo(() => unique(ccaOutcomes.map((row) => row.category)).sort(), [ccaOutcomes]);
  const visibleOutcomes = ccaOutcomes.filter((row) => (outcomeYear === "all" || String(row.year) === outcomeYear) && (outcomeCategory === "all" || row.category === outcomeCategory));

  const eventYears = useMemo(() => unique(nsgEvents.map((row) => String(row.eventYear || ""))).sort((a, b) => Number(b) - Number(a)), [nsgEvents]);
  const sports = useMemo(() => unique(nsgEvents.map((row) => row.sport)).sort(), [nsgEvents]);
  const visibleEvents = nsgEvents.filter((row) => (eventYear === "all" || String(row.eventYear) === eventYear) && (eventSport === "all" || row.sport === eventSport));
  const cutoffYears = useMemo(() => unique(cutoffs.map((row) => row.academicYear)).sort().reverse(), [cutoffs]);
  const visibleCutoffs = cutoffs.filter((row) => cutoffYear === "all" || row.academicYear === cutoffYear);
  const performanceYears = useMemo(() => unique(performanceInsights.map((row) => String(row.performanceYear))).sort().reverse(), [performanceInsights]);
  const visiblePerformance = performanceInsights.filter((row) => performanceYear === "all" || String(row.performanceYear) === performanceYear);
  const institutionYears = useMemo(() => unique(institutionStatistics.map((row) => String(row.academicYear))).sort().reverse(), [institutionStatistics]);
  const visibleInstitutionStatistics = institutionStatistics.filter((row) => institutionYear === "all" || String(row.academicYear) === institutionYear);

  return <div className={styles.explorer}>
    {p1Registration.length > 0 && <section id="admission" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">Admission</p><h2>P1 Registration</h2><p>先用 Phase 1 观察年度需求，再按报名阶段查看完整明细。</p></div><span className={styles.count}>{p1Registration.length} 条记录</span></div>
      {p1Trend.length > 1 && <div className={styles.trendCard}><div><h3>Phase 1 年度需求</h3><p>申请数与当期学额的对照；不代表其他报名阶段。</p></div><div className={styles.legend}><span><i className={styles.applicant}></i>申请</span><span><i className={styles.vacancy}></i>学额</span></div><div className={styles.bars}>{p1Trend.map((row) => <div className={styles.barGroup} key={row.year}><div className={styles.barSet} aria-label={`${row.year}: ${number(row.applicants)} applicants, ${number(row.vacancy)} vacancies`}><span className={styles.applicant} style={{ height: `${((row.applicants || 0) / p1Maximum) * 100}%` }}></span><span className={styles.vacancy} style={{ height: `${((row.vacancy || 0) / p1Maximum) * 100}%` }}></span></div><b>{row.year}</b></div>)}</div></div>}
      <div className={styles.filters}><label>年份<select value={p1Year} onChange={(event) => setP1Year(event.target.value)}><option value="all">全部年份</option>{p1Years.map((year) => <option key={year}>{year}</option>)}</select></label><label>报名阶段<select value={p1Phase} onChange={(event) => setP1Phase(event.target.value)}><option value="all">全部阶段</option>{p1Phases.map((phase) => <option key={phase}>{phase}</option>)}</select></label><span>{visibleP1.length} 条结果</span></div>
      <div className={styles.tableWrap}><table><thead><tr><th>年份</th><th>阶段</th><th>学额</th><th>申请</th><th>录取</th><th>总学额</th><th>Ballot</th></tr></thead><tbody>{visibleP1.map((row, index) => <tr key={`${row.year}-${row.phase}-${index}`}><td>{row.year}</td><td><span className={styles.phase}>{row.phase}</span></td><td>{number(row.vacancy)}</td><td>{number(row.applicants)}</td><td>{number(row.takenUp)}</td><td>{number(row.totalVacancy)}</td><td>{row.ballotDetail || "—"}</td></tr>)}</tbody></table></div>
    </section>}

    {cutoffs.length > 0 && <section id="cutoffs" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">Admission reference</p><h2>历年录取参考</h2><p>不同年份、学校类型和量尺不可直接横向比较。</p></div><span className={styles.count}>{cutoffs.length} 条记录</span></div>
      <div className={styles.filters}><label>学年<select value={cutoffYear} onChange={(event) => setCutoffYear(event.target.value)}><option value="all">全部学年</option>{cutoffYears.map((year) => <option key={year}>{year}</option>)}</select></label><span>{visibleCutoffs.length} 条结果</span></div>
      <div className={styles.tableWrap}><table><thead><tr><th>学年</th><th>课程</th><th>Stream</th><th>Affiliation</th><th>量尺</th><th>区间</th><th>Grade / GPA</th><th>Intake</th></tr></thead><tbody>{visibleCutoffs.map((row, index) => <tr key={`${row.academicYear}-${row.programme}-${row.stream}-${index}`}><td>{row.academicYear}</td><td>{row.programme}</td><td>{row.stream || "—"}</td><td>{row.affiliation || "—"}</td><td>{row.scoreSystem}</td><td>{row.rawValue || `${row.scoreLow ?? "—"} – ${row.scoreHigh ?? "—"}`}</td><td>{row.gradeProfile || (row.gpa ? row.gpa.toFixed(2) : "—")}</td><td>{number(row.intake)}</td></tr>)}</tbody></table></div>
    </section>}

    {performanceInsights.length > 0 && <section id="performance" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">Academic insight</p><h2>PSLE 学业表现</h2><p>仅展示学校层级的汇总指标，不展示任何个人成绩。</p></div><span className={styles.count}>{performanceInsights.length} 条记录</span></div>
      <div className={styles.filters}><label>年份<select value={performanceYear} onChange={(event) => setPerformanceYear(event.target.value)}><option value="all">全部年份</option>{performanceYears.map((year) => <option key={year}>{year}</option>)}</select></label><span>{visiblePerformance.length} 条结果</span></div>
      <div className={styles.ccaGrid}>{visiblePerformance.map((row) => <article className={styles.ccaCard} key={row.performanceYear}><span>{row.performanceYear} · Top 10 平均 AL {row.top10AvgAl ?? "—"}</span><strong>{row.scoreMin ?? "—"} – {row.scoreMax ?? "—"}</strong><small>区间学生 {number(row.studentsInRange)} · 年级规模 {number(row.cohortSize)} · 占比 {row.percentage === undefined ? "—" : `${row.percentage}%`}</small></article>)}</div>
    </section>}

    {institutionStatistics.length > 0 && <section id="institution-statistics" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">Institution profile</p><h2>{schoolContent.institutionStatisticsHeading}</h2><p>{schoolContent.institutionStatisticsIntro}</p></div><span className={styles.count}>{institutionStatistics.length} 条记录</span></div>
      <div className={styles.filters}><label>学年<select value={institutionYear} onChange={(event) => setInstitutionYear(event.target.value)}><option value="all">全部学年</option>{institutionYears.map((year) => <option key={year}>{year}</option>)}</select></label><span>{visibleInstitutionStatistics.length} 条结果</span></div>
      <div className={styles.ccaGrid}>{visibleInstitutionStatistics.map((row, index) => <article className={styles.ccaCard} key={`${row.academicYear}-${row.metric}-${row.sex}-${index}`}><span>{row.academicYear} · {row.sex || "全部"}</span><strong>{row.metric}</strong><small>{number(row.value)}</small></article>)}</div>
    </section>}

    {(programmes.length > 0 || currentCCAs.length > 0) && <section id="learning" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">Learning & co-curricular</p><h2>课程与当前 CCA</h2><p>按类别缩小范围，快速了解学校现有的课内外选择。</p></div><span className={styles.count}>{programmes.length + currentCCAs.length} 项</span></div>
      {programmes.length > 0 && <div className={styles.programmes}>{programmes.map((row, index) => <div className={styles.programme} key={`${row.category}-${row.title}-${index}`}><span>{row.category.toUpperCase()}</span><h3>{row.title}</h3><p>{row.domain || "特色课程"} · {row.dataYear}</p></div>)}</div>}
      {currentCCAs.length > 0 && <><div className={styles.filters}><label>CCA 类别<select value={ccaGroup} onChange={(event) => setCcaGroup(event.target.value)}><option value="all">全部类别</option>{ccaGroups.map((group) => <option key={group}>{label(group)}</option>)}</select></label><span>{visibleCCAs.length} 项</span></div><div className={styles.ccaGrid}>{visibleCCAs.map((row, index) => <div className={styles.ccaCard} key={`${row.grouping}-${row.genericName}-${index}`}><span>{label(row.grouping || "其他")}</span><strong>{row.customizedName || row.genericName}</strong>{row.customizedName && row.customizedName !== row.genericName && <small>{row.genericName}</small>}</div>)}</div></>}
    </section>}

    {(ccaOutcomes.length > 0 || ccaRankings.length > 0) && <section id="achievements" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">Historical CCA</p><h2>CCA 赛果与排名</h2><p>赛果与聚合排名分开展示，避免将不同类型指标混为一谈。</p></div><span className={styles.count}>{ccaOutcomes.length + ccaRankings.length} 条记录</span></div>
      {ccaRankings.length > 0 && <div className={styles.rankingGrid}>{ccaRankings.map((row, index) => <div className={styles.ranking} key={`${row.category}-${index}`}><b>#{row.rank}</b><div><span>{row.rankingYear} · {row.level}</span><strong>{row.category}</strong></div></div>)}</div>}
      {ccaOutcomes.length > 0 && <><div className={styles.filters}><label>年份<select value={outcomeYear} onChange={(event) => setOutcomeYear(event.target.value)}><option value="all">全部年份</option>{outcomeYears.map((year) => <option key={year}>{year}</option>)}</select></label><label>类别<select value={outcomeCategory} onChange={(event) => setOutcomeCategory(event.target.value)}><option value="all">全部类别</option>{outcomeCategories.map((category) => <option key={category}>{category}</option>)}</select></label><span>{visibleOutcomes.length} 条结果</span></div><div className={styles.tableWrap}><table><thead><tr><th>年份</th><th>类别</th><th>活动</th><th>成绩 / 奖项</th><th>组别</th></tr></thead><tbody>{visibleOutcomes.map((row, index) => <tr key={`${row.year}-${row.activity}-${index}`}><td>{row.year}</td><td>{row.category}</td><td>{row.activity}</td><td><strong>{row.award || "—"}</strong></td><td>{[row.gender, row.region, row.division].filter(Boolean).join(" · ") || "—"}</td></tr>)}</tbody></table></div></>}
    </section>}

    {nsgEvents.length > 0 && <section id="events" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">National School Games</p><h2>学校赛事记录</h2><p>学校名称出现在赛事材料中；这代表关联记录，不等同于获奖或排名。</p></div><span className={styles.count}>{nsgEvents.length} 项赛事</span></div>
      <div className={styles.filters}><label>年份<select value={eventYear} onChange={(event) => setEventYear(event.target.value)}><option value="all">全部年份</option>{eventYears.map((year) => <option key={year}>{year}</option>)}</select></label><label>项目<select value={eventSport} onChange={(event) => setEventSport(event.target.value)}><option value="all">全部项目</option>{sports.map((sport) => <option key={sport}>{sport}</option>)}</select></label><span>{visibleEvents.length} 项结果</span></div>
      <div className={styles.eventList}>{visibleEvents.map((row, index) => <div className={styles.event} key={`${row.title}-${index}`}><div><span>{row.eventYear || "—"}</span><strong>{row.title}</strong><small>{row.sport || "未分类"} · {row.council.toUpperCase()}</small></div><b>{row.relatedDocuments}<small>关联记录</small></b></div>)}</div>
    </section>}

    {!cutoffs.length && !p1Registration.length && !currentCCAs.length && !programmes.length && !ccaOutcomes.length && !nsgEvents.length && !performanceInsights.length && !institutionStatistics.length && <Empty>该学校目前只有基本资料；页面不会用其他学校或演示数据补齐。</Empty>}
  </div>;
}
