"use client";

import { useMemo, useState } from "react";
import type { P1Record } from "@/lib/api";
import styles from "./school-p1-insights.module.css";

export type P1PhaseKey = "1" | "2A" | "2A(1)" | "2A(2)" | "2B" | "2C" | "2C(S)" | "3";

export const P1_PHASE_ORDER: P1PhaseKey[] = ["1", "2A", "2A(1)", "2A(2)", "2B", "2C", "2C(S)", "3"];

const PHASE_LABELS: Record<P1PhaseKey, string> = {
  "1": "Phase 1",
  "2A": "Phase 2A",
  "2A(1)": "Phase 2A(1)",
  "2A(2)": "Phase 2A(2)",
  "2B": "Phase 2B",
  "2C": "Phase 2C",
  "2C(S)": "Phase 2C Supplementary",
  "3": "Phase 3",
};

const PHASE_NOTES: Record<P1PhaseKey, string> = {
  "1": "优先关系阶段，先观察早期需求",
  "2A": "关联与校友等资格的阶段",
  "2A(1)": "2A(1) 资格组的阶段记录",
  "2A(2)": "2A(2) 资格组的阶段记录",
  "2B": "特定家庭或社区条件的阶段",
  "2C": "其余符合资格家庭的主要阶段",
  "2C(S)": "补充报名阶段，通常学额较少",
  "3": "国际学生阶段，需按 MOE 独立流程",
};

export type P1Aggregate = {
  year: number;
  phase: P1PhaseKey;
  vacancy?: number;
  applicants?: number;
  takenUp?: number;
  totalVacancy?: number;
  ballotDetail?: string;
  pressure?: number;
  records: number;
};

export function normalizeP1Phase(value: string): P1PhaseKey {
  const phase = value.trim().toLowerCase().replace(/^phase\s*/, "").replace(/\s+/g, "");
  if (phase === "1") return "1";
  if (phase === "2a") return "2A";
  if (phase === "2a(1)" || phase === "2a1") return "2A(1)";
  if (phase === "2a(2)" || phase === "2a2") return "2A(2)";
  if (phase === "2b") return "2B";
  if (phase === "2c(s)" || phase === "2cs" || phase.includes("supplementary")) return "2C(S)";
  if (phase === "2c") return "2C";
  if (phase === "3") return "3";
  return value as P1PhaseKey;
}

export function p1PhaseLabel(value: string): string {
  const phase = normalizeP1Phase(value);
  return PHASE_LABELS[phase] || value;
}

const maxDefined = (values: Array<number | undefined>) => {
  const present = values.filter((value): value is number => value !== undefined && Number.isFinite(value));
  return present.length ? Math.max(...present) : undefined;
};

export function aggregateP1Records(records: P1Record[]): P1Aggregate[] {
  const groups = new Map<string, P1Record[]>();
  records.forEach((record) => {
    const phase = normalizeP1Phase(record.phase);
    const key = `${record.year}:${phase}`;
    groups.set(key, [...(groups.get(key) || []), record]);
  });

  return [...groups.entries()]
    .map(([key, rows]) => {
      const [yearValue, phaseValue] = key.split(":");
      const phase = phaseValue as P1PhaseKey;
      const applicants = maxDefined(rows.map((row) => row.applicants));
      const vacancy = maxDefined(rows.map((row) => row.vacancy));
      const ballotDetails = [...new Set(rows.map((row) => row.ballotDetail).filter(Boolean))];
      return {
        year: Number(yearValue),
        phase,
        applicants,
        vacancy,
        takenUp: maxDefined(rows.map((row) => row.takenUp)),
        totalVacancy: maxDefined(rows.map((row) => row.totalVacancy)),
        ballotDetail: ballotDetails.join(" · ") || undefined,
        pressure: applicants !== undefined && vacancy !== undefined && vacancy > 0 ? applicants / vacancy : undefined,
        records: rows.length,
      };
    })
    .sort((a, b) => a.year - b.year || P1_PHASE_ORDER.indexOf(a.phase) - P1_PHASE_ORDER.indexOf(b.phase));
}

const formatNumber = (value?: number) => value === undefined ? "—" : value.toLocaleString("en-SG");
const formatRatio = (value?: number) => value === undefined ? "—" : `${value.toFixed(2)}×`;
const average = (values: number[]) => values.length ? values.reduce((total, value) => total + value, 0) / values.length : undefined;

function pressureLabel(value?: number) {
  if (value === undefined) return "数据不足";
  if (value >= 1.15) return "需求偏高";
  if (value >= 0.8) return "需求中等";
  return "相对有余量";
}

function pressureTone(value?: number) {
  if (value === undefined) return styles.neutral;
  if (value >= 1.15) return styles.high;
  if (value >= 0.8) return styles.medium;
  return styles.low;
}

function latestRecord(rows: P1Aggregate[]) {
  return [...rows].sort((a, b) => b.year - a.year)[0];
}

function annualPressureRows(rows: P1Aggregate[]) {
  const byYear = new Map<number, P1Aggregate>();
  rows.filter((row) => row.pressure !== undefined).forEach((row) => {
    const existing = byYear.get(row.year);
    if (!existing || (row.pressure || 0) > (existing.pressure || 0)) byYear.set(row.year, row);
  });
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

function trendText(rows: P1Aggregate[]) {
  const comparable = rows.filter((row) => row.pressure !== undefined);
  if (comparable.length < 4) return "可比年份较少，先观察阶段压力";
  const recent = comparable.slice(-3).map((row) => row.pressure as number);
  const previous = comparable.slice(-6, -3).map((row) => row.pressure as number);
  const recentAverage = average(recent);
  const previousAverage = average(previous);
  if (recentAverage === undefined || previousAverage === undefined) return "可比年份较少，先观察阶段压力";
  const difference = recentAverage - previousAverage;
  if (Math.abs(difference) < 0.08) return "近三年整体稳定";
  return difference > 0 ? "近三年需求压力上升" : "近三年需求压力回落";
}

type DifficultyKey = "sc" | "pr" | "international";
export type DifficultyAssessment = {
  key: DifficultyKey;
  title: string;
  value: string;
  tone: string;
  confidence: string;
  summary: string;
  evidence: string;
  averagePressure?: number;
  comparableYears: number;
  totalYears: number;
};

const SC_PR_PHASES: P1PhaseKey[] = ["1", "2A", "2A(1)", "2A(2)", "2B", "2C", "2C(S)"];

function recentP1Years(rows: P1Aggregate[]) {
  return [...new Set(rows.map((row) => row.year))].sort((a, b) => a - b).slice(-3);
}

function annualPhaseSignals(rows: P1Aggregate[], years: number[], phases: P1PhaseKey[]) {
  return years.map((year) => {
    const candidates = rows.filter((row) => row.year === year && phases.includes(row.phase) && row.pressure !== undefined);
    return candidates.sort((a, b) => (b.pressure || 0) - (a.pressure || 0))[0];
  }).filter((row): row is P1Aggregate => Boolean(row));
}

function difficultyLevel(value?: number) {
  if (value === undefined) return { value: "数据不足", tone: styles.neutral };
  if (value >= 1.5) return { value: "高", tone: styles.high };
  if (value >= 1) return { value: "中高", tone: styles.medium };
  if (value >= 0.8) return { value: "中等", tone: styles.medium };
  return { value: "相对有余量", tone: styles.low };
}

function prRiskAssessment(rows: P1Aggregate[], years: number[]) {
  const phaseRows = rows.filter((row) => years.includes(row.year) && ["2C", "2C(S)"].includes(row.phase));
  const explicitPRBallots = phaseRows.filter((row) => row.ballotDetail?.includes("PR"));
  const oversubscribed = phaseRows.filter((row) => row.applicants !== undefined && row.vacancy !== undefined && row.applicants > row.vacancy);
  const noSupplementaryVacancy = phaseRows.some((row) => row.phase === "2C(S)" && row.vacancy === 0);
  const sharedSignals = annualPhaseSignals(rows, years, ["2C", "2C(S)"]);
  const averagePressure = average(sharedSignals.map((row) => row.pressure as number));
  if (!phaseRows.length) {
    return { value: "数据不足", tone: styles.neutral, summary: "公开数据没有足够的 2C / 2C Supplementary 记录，不能判断 PR 名额风险。", evidence: "近三年没有可比的 PR 相关阶段记录", averagePressure, comparableYears: sharedSignals.length };
  }
  const constrained = explicitPRBallots.length > 0 || oversubscribed.length > 0;
  const value = constrained ? "名额高风险" : averagePressure !== undefined && averagePressure >= 0.8 ? "需要谨慎" : "相对有余量";
  const tone = constrained ? styles.high : value === "需要谨慎" ? styles.medium : styles.low;
  const evidence = [
    ...oversubscribed.slice(-2).map((row) => `${row.year} ${p1PhaseLabel(row.phase)} ${formatRatio(row.pressure)}`),
    ...(noSupplementaryVacancy ? ["2C Supplementary 无学额"] : []),
    ...explicitPRBallots.slice(-2).map((row) => `${row.year} ${row.ballotDetail}`),
  ].join(" · ");
  return {
    value,
    tone,
    summary: constrained
      ? "公开数据没有单独公布 PR 申请人数；但 2C/2C Supplementary 学额紧张，且 SC 优先于 PR 分配，PR 风险不能与 SC 共用一个需求值。"
      : "PR 申请人数未单独公布，当前只能结合共享阶段压力与当年名额作方向性判断。",
    evidence: evidence || "近三年没有出现明确 PR 抽签标记",
    averagePressure,
    comparableYears: sharedSignals.length,
  };
}

function pressureEvidence(signals: P1Aggregate[]) {
  return signals.map((row) => `${row.year} ${p1PhaseLabel(row.phase)} ${formatRatio(row.pressure)}`).join(" · ");
}

export function buildDifficultyAssessments(rows: P1Aggregate[]): DifficultyAssessment[] {
  const years = recentP1Years(rows);
  const scPrSignals = annualPhaseSignals(rows, years, SC_PR_PHASES);
  const averagePressure = average(scPrSignals.map((row) => row.pressure as number));
  const level = difficultyLevel(averagePressure);
  const phaseEvidence = pressureEvidence(scPrSignals);
  const commonStats = { averagePressure, comparableYears: scPrSignals.length, totalYears: years.length };
  const sc: DifficultyAssessment = {
    key: "sc",
    title: "新加坡公民 SC",
    value: level.value,
    tone: level.tone,
    confidence: scPrSignals.length >= 2 ? "中" : "低",
    summary: averagePressure === undefined ? "近三年没有足够的申请/学额对照" : "按 SC/PR 共用阶段的需求压力观察，热门阶段通常需要结合距离与抽签规则。",
    evidence: phaseEvidence || "近三年没有可比阶段记录",
    ...commonStats,
  };
  const pr: DifficultyAssessment = {
    key: "pr",
    title: "永久居民 PR",
    ...(() => {
      const risk = prRiskAssessment(rows, years);
      return { value: risk.value, tone: risk.tone, confidence: risk.comparableYears >= 2 ? "低—中" : "低", summary: risk.summary, evidence: risk.evidence, averagePressure: risk.averagePressure, comparableYears: risk.comparableYears, totalYears: years.length };
    })(),
  };
  const internationalSignals = annualPhaseSignals(rows, years, ["3"]);
  const internationalPressure = average(internationalSignals.map((row) => row.pressure as number));
  const internationalLevel = difficultyLevel(internationalPressure);
  const international: DifficultyAssessment = {
    key: "international",
    title: "外国学生",
    value: internationalPressure === undefined ? "数据不足" : internationalLevel.value,
    tone: internationalPressure === undefined ? styles.neutral : internationalLevel.tone,
    confidence: internationalSignals.length >= 2 ? "低—中" : "低",
    summary: internationalPressure === undefined ? "近三年 Phase 3 没有同时具备申请数和学额的可比记录，不能用 SC/PR 阶段替代。" : "按 Phase 3 的需求压力观察；国际学生需按 MOE 的独立流程申请。",
    evidence: pressureEvidence(internationalSignals) || "Phase 3 近三年没有可比申请/学额数据",
    averagePressure: internationalPressure,
    comparableYears: internationalSignals.length,
    totalYears: years.length,
  };
  return [sc, pr, international];
}

function P1DifficultyAssessment({ rows }: { rows: P1Aggregate[] }) {
  const assessments = buildDifficultyAssessments(rows);
  const years = recentP1Years(rows);
  const phaseCounts = years.map((year) => rows.filter((row) => row.year === year).length);
  const latestYearIsPartial = phaseCounts.length > 1 && phaseCounts[phaseCounts.length - 1] < Math.max(...phaseCounts.slice(0, -1));
  return <section className={styles.difficultyBlock} aria-label="近三年 P1 身份难度评估">
    <div className={styles.difficultyHeading}><div><p className="eyebrow">IDENTITY-AWARE READ</p><h3>近三年入学难度（按身份）</h3><p>SC / PR 先看 Phase 1–2C，国际学生单独看 Phase 3。用最近 {years.length || "—"} 年的阶段压力做方向性评估；这不是录取概率，也不替代当年 MOE 资格与名额规则。{latestYearIsPartial ? "最新年度目前只有部分阶段记录，结论会标记为方向性。" : ""}</p></div><span className={styles.difficultyWindow}>{years.length ? `${years[0]}–${years[years.length - 1]}` : "暂无年份"}</span></div>
    <div className={styles.difficultyGrid}>{assessments.map((assessment) => <article className={styles.difficultyCard} key={assessment.key}>
      <div className={styles.difficultyCardTop}><span>{assessment.title}</span><strong className={assessment.tone}>{assessment.value}</strong></div>
      <p>{assessment.summary}</p>
      <div className={styles.difficultyStats}><div><span>近三年均值</span><b>{formatRatio(assessment.averagePressure)}</b></div><div><span>可比年份</span><b>{assessment.comparableYears}/{assessment.totalYears}</b></div><div><span>置信度</span><b>{assessment.confidence}</b></div></div>
      <small>依据：{assessment.evidence}</small>
    </article>)}</div>
  </section>;
}

function P1Summary({ rows, activePhase }: { rows: P1Aggregate[]; activePhase: P1PhaseKey | "all" }) {
  const phaseRows = activePhase === "all" ? annualPressureRows(rows) : rows.filter((row) => row.phase === activePhase);
  const latest = latestRecord(phaseRows);
  const comparable = phaseRows.filter((row) => row.pressure !== undefined);
  const averagePressure = average(comparable.map((row) => row.pressure as number));
  const title = activePhase === "all" ? "全部阶段" : p1PhaseLabel(activePhase);
  const latestPhaseNote = activePhase === "all" && latest ? ` · ${p1PhaseLabel(latest.phase)}` : "";
  const metricNote = latest?.applicants !== undefined && latest.vacancy !== undefined
    ? `${formatNumber(latest.applicants)} 申请 / ${formatNumber(latest.vacancy)} 学额${latestPhaseNote}`
    : latest?.takenUp !== undefined ? `${formatNumber(latest.takenUp)} 已录取；申请数未记录${latestPhaseNote}` : `申请数与学额尚未同时记录${latestPhaseNote}`;

  return <div className={styles.summaryGrid} aria-label={`${title} 综合评估`}>
    <div className={styles.summaryCard}><span>最新可比年</span><strong>{latest?.year || "—"}</strong><small>{title}</small></div>
    <div className={styles.summaryCard}><span>申请 / 学额</span><strong>{formatRatio(latest?.pressure)}</strong><small>{metricNote}</small></div>
    <div className={styles.summaryCard}><span>阶段判断</span><strong className={pressureTone(latest?.pressure)}>{pressureLabel(latest?.pressure)}</strong><small>全期平均 {formatRatio(averagePressure)}</small></div>
    <div className={styles.summaryCard}><span>趋势</span><strong>{trendText(phaseRows)}</strong><small>{comparable.length} 个可比年份</small></div>
  </div>;
}

function P1Chart({ rows, activePhase }: { rows: P1Aggregate[]; activePhase: P1PhaseKey | "all" }) {
  const isAll = activePhase === "all";
  const phaseRows = isAll ? annualPressureRows(rows) : rows.filter((row) => row.phase === activePhase);
  const comparableRows = isAll ? phaseRows : phaseRows.filter((row) => row.applicants !== undefined || row.vacancy !== undefined);
  const chartRows = comparableRows.slice(-10);
  const maxValue = isAll ? Math.max(1.5, ...chartRows.map((row) => row.pressure || 0)) : Math.max(1, ...chartRows.flatMap((row) => [row.applicants || 0, row.vacancy || 0]));

  if (!chartRows.length) return <p className={styles.empty}>这个阶段目前没有可绘制的历史记录。</p>;

  return <div className={styles.chartCard}>
    <div className={styles.chartHeader}>
      <div><h3>{isAll ? "各阶段压力概览" : `${p1PhaseLabel(activePhase)} 年度需求`}</h3><p>{isAll ? "每年显示申请数/学额比最高的阶段，点击阶段标签查看完整趋势。" : "申请数与该阶段可用学额对照；申请数超过学额时，通常需要结合资格与抽签规则阅读。"}</p></div>
      <div className={styles.legend} aria-label="图表图例">{isAll ? <span><i className={styles.pressure}></i>最高申请/学额比</span> : <><span><i className={styles.applicant}></i>申请</span><span><i className={styles.vacancy}></i>学额</span></>}</div>
    </div>
    <div className={`${styles.bars} ${isAll ? styles.pressureBars : ""}`} role="img" aria-label={`${isAll ? "各阶段最高申请学额比" : p1PhaseLabel(activePhase)} 历史图表`}>
      {chartRows.map((row) => {
        const heightApplicants = row.applicants === undefined ? 0 : Math.max(3, (row.applicants / maxValue) * 100);
        const heightVacancy = row.vacancy === undefined ? 0 : Math.max(3, (row.vacancy / maxValue) * 100);
        const heightPressure = row.pressure === undefined ? 0 : Math.min(100, Math.max(3, (row.pressure / maxValue) * 100));
        const label = isAll ? pressureLabel(row.pressure) : `${formatNumber(row.applicants)} 申请，${formatNumber(row.vacancy)} 学额`;
        return <div className={styles.barGroup} key={`${row.year}-${row.phase}`}>
          <div className={styles.barSet} title={`${row.year} · ${isAll ? `${p1PhaseLabel(row.phase)} ${formatRatio(row.pressure)}` : label}`}>
            {isAll ? <span className={`${styles.pressure} ${pressureTone(row.pressure)}`} style={{ height: `${heightPressure}%` }} /> : <><span className={styles.applicant} style={{ height: `${heightApplicants}%` }} /><span className={styles.vacancy} style={{ height: `${heightVacancy}%` }} /></>}
          </div>
          <b>{row.year}</b>
          {isAll && <small>{p1PhaseLabel(row.phase).replace("Phase ", "")}</small>}
        </div>;
      })}
    </div>
    <div className={styles.chartFootnote}>{chartRows.length < comparableRows.length ? `图表显示最近 ${chartRows.length} 个可比年份；完整记录见下方表格。` : "数据不足的年份保留在表格中，不会用其他阶段的数字补齐。"}</div>
  </div>;
}

function PhaseAssessments({ rows, phases }: { rows: P1Aggregate[]; phases: P1PhaseKey[] }) {
  return <div className={styles.assessmentBlock}>
    <div className={styles.assessmentHeading}><div><p className="eyebrow">STAGE-BY-STAGE READ</p><h3>报名阶段综合评估</h3><p>每个阶段的资格、可用学额和申请人数不同。这里用申请/学额比帮助判断需求强弱，不代表录取概率。</p></div><span className={styles.assessmentCount}>{phases.length} 个阶段</span></div>
    <div className={styles.phaseGrid}>{phases.map((phase) => {
      const phaseRows = rows.filter((row) => row.phase === phase);
      const latest = latestRecord(phaseRows);
      const comparable = phaseRows.filter((row) => row.pressure !== undefined);
      const averagePressure = average(comparable.map((row) => row.pressure as number));
      return <article className={styles.phaseCard} key={phase}>
        <div className={styles.phaseCardTop}><span className={styles.phaseBadge}>{p1PhaseLabel(phase)}</span><strong className={pressureTone(latest?.pressure)}>{pressureLabel(latest?.pressure)}</strong></div>
        <p>{PHASE_NOTES[phase]}</p>
        <dl><div><dt>最新记录</dt><dd>{latest?.year || "—"}</dd></div><div><dt>申请数</dt><dd>{formatNumber(latest?.applicants)}</dd></div><div><dt>学额</dt><dd>{formatNumber(latest?.vacancy)}</dd></div><div><dt>全期平均</dt><dd>{formatRatio(averagePressure)}</dd></div></dl>
      </article>;
    })}</div>
  </div>;
}

export function SchoolP1Insights({ records }: { records: P1Record[] }) {
  const [activePhase, setActivePhase] = useState<P1PhaseKey | "all">("1");
  const [p1Year, setP1Year] = useState("all");
  const [p1Phase, setP1Phase] = useState("all");
  const aggregates = useMemo(() => aggregateP1Records(records), [records]);
  const phases = useMemo(() => P1_PHASE_ORDER.filter((phase) => aggregates.some((row) => row.phase === phase)), [aggregates]);
  const years = useMemo(() => [...new Set(records.map((row) => String(row.year)))].sort((a, b) => Number(b) - Number(a)), [records]);
  const rawPhases = useMemo(() => [...new Set(records.map((row) => row.phase))].sort(), [records]);
  const visibleRows = records.filter((row) => (p1Year === "all" || String(row.year) === p1Year) && (p1Phase === "all" || row.phase === p1Phase));
  const phaseTabs = phases.length ? phases : P1_PHASE_ORDER;
  const effectiveActivePhase = activePhase === "all" || phases.includes(activePhase) ? activePhase : phases[0] || "all";

  return <div className={styles.p1Insights}>
    <div className={styles.phaseTabs} role="tablist" aria-label="P1 报名阶段">
      <button type="button" className={effectiveActivePhase === "all" ? styles.activeTab : ""} onClick={() => setActivePhase("all")} aria-selected={effectiveActivePhase === "all"} role="tab">综合评估</button>
      {phaseTabs.map((phase) => <button type="button" className={effectiveActivePhase === phase ? styles.activeTab : ""} onClick={() => setActivePhase(phase)} aria-selected={effectiveActivePhase === phase} role="tab" key={phase}>{p1PhaseLabel(phase)}</button>)}
    </div>
    <P1Summary rows={aggregates} activePhase={effectiveActivePhase} />
    <P1DifficultyAssessment rows={aggregates} />
    <P1Chart rows={aggregates} activePhase={effectiveActivePhase} />
    <PhaseAssessments rows={aggregates} phases={phases} />
    <div className={styles.filters}><label>年份<select value={p1Year} onChange={(event) => setP1Year(event.target.value)}><option value="all">全部年份</option>{years.map((year) => <option key={year}>{year}</option>)}</select></label><label>报名阶段<select value={p1Phase} onChange={(event) => setP1Phase(event.target.value)}><option value="all">全部阶段</option>{rawPhases.map((phase) => <option key={phase} value={phase}>{p1PhaseLabel(phase)}</option>)}</select></label><span>{visibleRows.length} 条明细 · {records.length} 条原始记录已整理</span></div>
    <div className={styles.tableWrap}><table><thead><tr><th>年份</th><th>阶段</th><th>学额</th><th>申请</th><th>录取</th><th>总学额</th><th>申请 / 学额</th><th>Ballot</th></tr></thead><tbody>{visibleRows.map((row, index) => { const aggregate = aggregates.find((item) => item.year === row.year && item.phase === normalizeP1Phase(row.phase)); return <tr key={`${row.year}-${row.phase}-${index}`}><td>{row.year}</td><td><span className={styles.phase}>{p1PhaseLabel(row.phase)}</span></td><td>{formatNumber(row.vacancy)}</td><td>{formatNumber(row.applicants)}</td><td>{formatNumber(row.takenUp)}</td><td>{formatNumber(row.totalVacancy)}</td><td>{formatRatio(aggregate?.pressure)}</td><td>{row.ballotDetail || "—"}</td></tr>; })}</tbody></table></div>
    <p className={styles.disclaimer}>阅读提示：申请/学额比是需求观察指标，不是录取保证。P1 各阶段的身份资格、优先顺序与抽签规则会按当年 MOE 公告执行。</p>
  </div>;
}
