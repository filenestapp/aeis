"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useEffect } from "react";
import type { P1RegistrationLiveSnapshot, P1RegistrationWindow, P1SchoolRecord } from "@/lib/api";
import { refreshP1Registration, refreshP1RegistrationWindows } from "@/lib/browser-api";
import { P1RuleChange } from "@/components/p1-rule-change";
import { p1RegistrationContent } from "@/lib/p1-registration-content.zh-SG";
import styles from "./p1-registration-topic.module.css";

const phaseOrder = ["1", "2A", "2B", "2C", "2C(S)", "3"];

type TimelineState = "upcoming" | "live" | "ended";

function phaseState(window: P1RegistrationWindow, now: number): TimelineState {
  const opensAt = Date.parse(window.opensAt);
  const closesAt = Date.parse(window.closesAt);
  if (now < opensAt) return "upcoming";
  if (now < closesAt) return "live";
  return "ended";
}

function singaporeDay(value: number) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function registrationDay(window: P1RegistrationWindow, now: number) {
  const opensAt = Date.parse(window.opensAt);
  const closesAt = Date.parse(window.closesAt);
  const totalDays = Math.max(1, Math.round((Date.parse(singaporeDay(closesAt) + "T00:00:00+08:00") - Date.parse(singaporeDay(opensAt) + "T00:00:00+08:00")) / 86400000) + 1);
  const current = Math.floor((Date.parse(singaporeDay(now) + "T00:00:00+08:00") - Date.parse(singaporeDay(opensAt) + "T00:00:00+08:00")) / 86400000) + 1;
  return { day: Math.min(Math.max(current, 1), totalDays), totalDays };
}

function formatSingaporeDate(value: string, includeTime = true) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-SG", {
    timeZone: "Asia/Singapore",
    month: "numeric",
    day: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  }).format(date);
}

function formatCountdown(window: P1RegistrationWindow, now: number) {
  const remaining = Math.max(0, Date.parse(window.closesAt) - now);
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return `${hours}时 ${String(minutes).padStart(2, "0")}分 ${String(seconds).padStart(2, "0")}秒`;
}

function phaseLabel(phase: string) {
  return phase === "2C(S)" ? "Phase 2C Supplementary" : `Phase ${phase}`;
}

function syncTime(value?: string) {
  if (!value) return p1RegistrationContent.timelineSection.notSynced;
  return formatSingaporeDate(value);
}

function formatNumber(value?: number) {
  return value === undefined ? p1RegistrationContent.dataSection.notAvailable : value.toLocaleString("en-SG");
}

function formatPressure(row: P1SchoolRecord) {
  if (row.applicants === undefined || row.vacancy === undefined || row.vacancy <= 0) return p1RegistrationContent.dataSection.notAvailable;
  return `${(row.applicants / row.vacancy).toFixed(2)}×`;
}

function pressureTone(row: P1SchoolRecord) {
  if (row.applicants === undefined || row.vacancy === undefined || row.vacancy <= 0) return styles.neutral;
  if (row.applicants / row.vacancy >= 1.15) return styles.high;
  if (row.applicants / row.vacancy >= 0.8) return styles.medium;
  return styles.low;
}

export function P1RegistrationTopic({ rows, windows: initialWindows, live: initialLive }: { rows: P1SchoolRecord[]; windows: P1RegistrationWindow[]; live: P1RegistrationLiveSnapshot }) {
  const currentYear = new Date().getFullYear();
  const [liveRows, setLiveRows] = useState(rows);
  const [windowState, setWindowState] = useState({ windows: initialWindows, live: initialLive });
  const [clock, setClock] = useState(() => Date.now());
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const clockTimer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      setIsSyncing(true);
      const [windowsResult, registrationsResult] = await Promise.all([
        refreshP1RegistrationWindows(currentYear),
        refreshP1Registration({ fromYear: currentYear, toYear: currentYear, limit: 5000 }),
      ]);
      if (disposed) return;
      if (windowsResult.data.length) setWindowState({ windows: windowsResult.data, live: windowsResult.live });
      if (registrationsResult.data.length) {
        setLiveRows((current) => [...current.filter((row) => row.year !== currentYear), ...registrationsResult.data]);
      }
      setIsSyncing(false);
    };
    refresh();
    const refreshTimer = window.setInterval(refresh, 60_000);
    return () => {
      disposed = true;
      window.clearInterval(refreshTimer);
    };
  }, [currentYear]);

  const years = useMemo(() => [...new Set(rows.map((row) => row.year))].sort((a, b) => b - a), [rows]);
  const phases = useMemo(() => phaseOrder.filter((phase) => rows.some((row) => row.phase === phase)), [rows]);
  const defaultPhase = phases.includes("2C") ? "2C" : "all";
  const [selectedYear, setSelectedYear] = useState("latest");
  const [selectedPhase, setSelectedPhase] = useState(defaultPhase);
  const [query, setQuery] = useState("");
  const latestYear = years[0];
  const activeYear = selectedYear === "latest" ? latestYear : selectedYear === "all" ? undefined : Number(selectedYear);
  const latestRows = liveRows.filter((row) => row.year === latestYear);
  const visibleRows = liveRows.filter((row) =>
    (activeYear === undefined || row.year === activeYear)
    && (selectedPhase === "all" || row.phase === selectedPhase)
    && (!query.trim() || `${row.schoolName} ${row.planningArea || ""}`.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const schoolCount = new Set(latestRows.map((row) => row.schoolId)).size;
  const phaseCount = new Set(latestRows.map((row) => row.phase)).size;
  const timelineWindows = windowState.windows;
  const liveWindow = timelineWindows.find((item) => phaseState(item, clock) === "live");
  const nextWindow = timelineWindows.find((item) => phaseState(item, clock) === "upcoming");
  const liveStatus = liveWindow ? "live" : nextWindow ? "upcoming" : timelineWindows.length ? "ended" : "upcoming";
  const liveDay = liveWindow ? registrationDay(liveWindow, clock) : undefined;
  const localLivePhase = liveWindow?.phase || windowState.live.livePhase.replace(/^Phase\s+/, "");
  const displayWindow = liveWindow || nextWindow;

  return <main className={styles.topic}>
    <header className={styles.hero}>
      <div className={styles.heroCopy}>
        <p className="eyebrow">{p1RegistrationContent.eyebrow}</p>
        <h1>{p1RegistrationContent.title}</h1>
        <p>{p1RegistrationContent.description}</p>
      </div>
      <div className={styles.heroAside}>
        <div className={styles.localDataCard}>
          <span>{p1RegistrationContent.localDataLabel}</span>
          <strong>{latestYear ? `${latestYear} 年已采集` : "数据整理中"}</strong>
          <small>{p1RegistrationContent.localDataBody}</small>
        </div>
        <div className={styles.liveMonitor} aria-live="polite">
          <div className={styles.liveMonitorHead}><span className={liveStatus === "live" ? styles.liveDot : styles.neutralDot} />{liveStatus === "live" ? p1RegistrationContent.timelineSection.liveLabel : liveStatus === "upcoming" ? p1RegistrationContent.timelineSection.upcomingLabel : p1RegistrationContent.timelineSection.endedLabel}</div>
          <strong>{localLivePhase ? phaseLabel(localLivePhase) : p1RegistrationContent.timelineSection.notSynced}</strong>
          {liveStatus === "live" && liveWindow && liveDay && <span>{p1RegistrationContent.timelineSection.dayLabel(liveDay.day, liveDay.totalDays)} · {p1RegistrationContent.timelineSection.countdownLabel} {formatCountdown(liveWindow, clock)}</span>}
          {liveStatus === "upcoming" && displayWindow && <span>{p1RegistrationContent.timelineSection.opensLabel} {formatSingaporeDate(displayWindow.opensAt)}</span>}
          {liveStatus === "ended" && <span>{p1RegistrationContent.timelineSection.closedLabel}</span>}
          <small>{p1RegistrationContent.timelineSection.syncLabel(syncTime(windowState.live.retrievedAt))} · {isSyncing ? "正在检查…" : p1RegistrationContent.timelineSection.pollingLabel}</small>
        </div>
      </div>
    </header>

    <nav className={styles.topicNav} aria-label="P1 专题导航">
      {Object.entries(p1RegistrationContent.navigation).map(([key, label]) => <a href={`#${key}`} key={key}>{label}</a>)}
    </nav>

    <section id="overview" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">START WITH THE PATH</p><h2>{p1RegistrationContent.overview.title}</h2><p>{p1RegistrationContent.overview.body}</p></div><span className={styles.window}>{years.length ? p1RegistrationContent.dataWindow(Math.min(...years), Math.max(...years)) : "暂无数据"}</span></div>
      <div className={styles.statGrid}>
        <article><span>{p1RegistrationContent.overview.stats.schools}</span><strong>{schoolCount || "—"}</strong><small>{latestYear || "—"} 年</small></article>
        <article><span>{p1RegistrationContent.overview.stats.records}</span><strong>{latestRows.length || "—"}</strong><small>{latestYear ? p1RegistrationContent.latestSnapshot(latestYear, latestRows.length) : "—"}</small></article>
        <article><span>{p1RegistrationContent.overview.stats.years}</span><strong>{years.length || "—"}</strong><small>{years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "—"}</small></article>
        <article><span>{p1RegistrationContent.overview.stats.latestPhase}</span><strong>{p1RegistrationContent.overview.latestPhase}</strong><small>{phaseCount || "—"} 个阶段有记录</small></article>
      </div>
    </section>

    <P1RuleChange locale="zh-SG" />

    <section id="timeline" className={`${styles.section} ${styles.timelineSection}`}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">{p1RegistrationContent.timelineSection.eyebrow}</p><h2>{p1RegistrationContent.timelineSection.title}</h2><p>{p1RegistrationContent.timelineSection.body}</p></div><span className={styles.window}>{timelineWindows.length ? `${timelineWindows[0].year} 年` : "—"}</span></div>
      {timelineWindows.length ? <div className={styles.timelineRail}>{timelineWindows.map((item, index) => {
        const state = phaseState(item, clock);
        const day = state === "live" ? registrationDay(item, clock) : undefined;
        return <article className={`${styles.timelineItem} ${styles[state]}`} key={`${item.year}-${item.phase}`}>
          <div className={styles.timelineMarker}><span>{String(index + 1).padStart(2, "0")}</span></div>
          <div className={styles.timelineBody}>
            <div className={styles.timelineHead}><span className={styles.timelineStatus}>{state === "live" ? p1RegistrationContent.timelineSection.liveLabel : state === "upcoming" ? p1RegistrationContent.timelineSection.upcomingLabel : p1RegistrationContent.timelineSection.endedLabel}</span><strong>{phaseLabel(item.phase)}</strong>{day && <small>{p1RegistrationContent.timelineSection.dayLabel(day.day, day.totalDays)}</small>}</div>
            <div className={styles.timelineDates}><span><b>{p1RegistrationContent.timelineSection.opensLabel}</b>{formatSingaporeDate(item.opensAt)}</span><span><b>{p1RegistrationContent.timelineSection.closesLabel}</b>{formatSingaporeDate(item.closesAt)}</span><span><b>{p1RegistrationContent.timelineSection.resultsLabel}</b>{item.resultsOn ? formatSingaporeDate(item.resultsOn, false) : "—"}</span></div>
            {state === "live" && <p className={styles.timelineCountdown}>{p1RegistrationContent.timelineSection.countdownLabel}：{formatCountdown(item, clock)}</p>}
          </div>
        </article>;
      })}</div> : <p className={styles.empty}>{p1RegistrationContent.timelineSection.notSynced}</p>}
      <aside className={styles.phase3Note}><strong>{p1RegistrationContent.timelineSection.phase3Note.title}</strong><p>{p1RegistrationContent.timelineSection.phase3Note.body}</p><span>{p1RegistrationContent.timelineSection.phase3Note.timing}</span></aside>
      <p className={styles.note}>{p1RegistrationContent.timelineSection.updateNote}</p>
    </section>

    <section id="phases" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">01 · ELIGIBILITY</p><h2>{p1RegistrationContent.phaseSection.title}</h2><p>{p1RegistrationContent.phaseSection.body}</p></div></div>
      <div className={styles.phaseGrid}>{p1RegistrationContent.phaseSection.phases.map((phase) => <article className={styles.phaseCard} key={phase.key}><span>{phase.label}</span><h3>{phase.title}</h3><p>{phase.body}</p></article>)}</div>
      <p className={styles.note}>{p1RegistrationContent.phaseSection.historyNote}</p>
    </section>

    <section id="balloting" className={`${styles.section} ${styles.tintSection}`}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">02 · PRIORITY & DISTANCE</p><h2>{p1RegistrationContent.ballotingSection.title}</h2><p>{p1RegistrationContent.ballotingSection.body}</p></div></div>
      <div className={styles.ballotLayout}>
        <div className={styles.groupGrid}>{p1RegistrationContent.ballotingSection.groups.map((group, index) => <article className={styles.groupCard} key={group.label}><b>{index + 1}</b><div><strong>{group.label}</strong><p>{group.body}</p></div></article>)}</div>
        <aside className={styles.waterfall}><span>{p1RegistrationContent.ballotingSection.waterfallTitle}</span><strong>1 → 2 → 3 → 4 → 5 → 6</strong><p>{p1RegistrationContent.ballotingSection.waterfallBody}</p></aside>
      </div>
      <div className={styles.symbolBlock}><h3>{p1RegistrationContent.ballotingSection.symbolsTitle}</h3><div className={styles.symbolGrid}>{p1RegistrationContent.ballotingSection.symbols.map(([symbol, body]) => <div key={symbol}><code>{symbol}</code><span>{body}</span></div>)}</div></div>
      <p className={styles.warning}>{p1RegistrationContent.ballotingSection.prNote}</p>
      <p className={styles.warning}>{p1RegistrationContent.ballotingSection.ruleNote} <a className={styles.localLink} href="#rules-2027">{p1RegistrationContent.ruleLinkLabel}</a></p>
    </section>

    <section id="pv" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">03 · PHASE 2B</p><h2>{p1RegistrationContent.pvSection.title}</h2><p>{p1RegistrationContent.pvSection.body}</p></div><Link className={styles.localLink} href="/guides/p1-registration/pv">{p1RegistrationContent.pvSection.localListLabel}</Link></div>
      <div className={styles.pvLayout}><div className={styles.factList}>{p1RegistrationContent.pvSection.facts.map((fact) => <p key={fact}><span>✓</span>{fact}</p>)}</div><aside className={styles.pvCallout}><strong>先查校方要求</strong><p>{p1RegistrationContent.pvSection.caveat}</p></aside></div>
    </section>

    <section id="practices" className={styles.section}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">04 · DECISION PRACTICE</p><h2>{p1RegistrationContent.practicesSection.title}</h2><p>{p1RegistrationContent.practicesSection.body}</p></div></div>
      <div className={styles.practiceGrid}>{p1RegistrationContent.practicesSection.practices.map((practice, index) => <article className={styles.practiceCard} key={practice.title}><span>0{index + 1}</span><h3>{practice.title}</h3><p>{practice.body}</p></article>)}</div>
    </section>

    <section id="data" className={`${styles.section} ${styles.dataSection}`}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">LIVE LOCAL VIEW</p><h2>{p1RegistrationContent.dataSection.title}</h2><p>{p1RegistrationContent.dataSection.body}</p><p>{p1RegistrationContent.dataSection.ruleNote} <a className={styles.localLink} href="#rules-2027">{p1RegistrationContent.ruleLinkLabel}</a></p></div><span className={styles.window}>{latestYear ? p1RegistrationContent.latestSnapshot(latestYear, latestRows.length) : "暂无数据"}</span></div>
      <div className={styles.filters}>
        <label>{p1RegistrationContent.dataSection.yearLabel}<select value={selectedYear} onChange={(event) => setSelectedYear(event.target.value)}><option value="latest">最近年份</option><option value="all">全部年份</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label>{p1RegistrationContent.dataSection.phaseLabel}<select value={selectedPhase} onChange={(event) => setSelectedPhase(event.target.value)}><option value="all">{p1RegistrationContent.dataSection.allPhases}</option>{phases.map((phase) => <option key={phase} value={phase}>{p1RegistrationContent.phaseSection.phases.find((item) => item.key === phase)?.label || phase}</option>)}</select></label>
        <label className={styles.searchField}>{p1RegistrationContent.dataSection.searchLabel}<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={p1RegistrationContent.dataSection.searchPlaceholder} /></label>
        <span>{p1RegistrationContent.dataSection.rowCount(visibleRows.length)}</span>
      </div>
      <div className={styles.tableWrap}><table><thead><tr><th>{p1RegistrationContent.dataSection.schoolLabel}</th><th>{p1RegistrationContent.dataSection.areaLabel}</th><th>{p1RegistrationContent.dataSection.yearLabel}</th><th>{p1RegistrationContent.dataSection.phaseLabel}</th><th>{p1RegistrationContent.dataSection.vacancyLabel}</th><th>{p1RegistrationContent.dataSection.applicantsLabel}</th><th>{p1RegistrationContent.dataSection.takenLabel}</th><th>{p1RegistrationContent.dataSection.pressureLabel}</th><th>{p1RegistrationContent.dataSection.ballotLabel}</th></tr></thead><tbody>{visibleRows.map((row) => <tr key={`${row.schoolId}-${row.year}-${row.phase}`}><td><a href={`/schools/${row.schoolSlug}`}>{row.schoolName}</a></td><td>{row.planningArea || p1RegistrationContent.dataSection.notAvailable}</td><td>{row.year}</td><td><span className={styles.phaseBadge}>{p1RegistrationContent.phaseSection.phases.find((item) => item.key === row.phase)?.label || row.phase}</span></td><td>{formatNumber(row.vacancy)}</td><td>{formatNumber(row.applicants)}</td><td>{formatNumber(row.takenUp)}</td><td className={pressureTone(row)}>{formatPressure(row)}</td><td>{row.ballotDetail || p1RegistrationContent.dataSection.notAvailable}</td></tr>)}</tbody></table>{!visibleRows.length && <p className={styles.empty}>{p1RegistrationContent.dataSection.noData}</p>}</div>
    </section>

  </main>;
}
