"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Bell, CalendarBlank, Clock, Funnel, GraduationCap, ListBullets, MapTrifold, Sparkle } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import type { CalendarEvent } from "@/lib/api";
import styles from "./public-academic-timeline.module.css";

type ViewMode = "month" | "list";
type StageFilter = "all" | "primary" | "secondary" | "postsecondary";

const categoryLabels: Record<string, string> = {
  Admissions: "报名与录取",
  "Public holidays": "官方假日",
  "School terms": "学校学期",
  "School holidays": "学校假期",
  "National exams": "全国考试",
  "GIRO deductions": "费用安排",
};

const titleLabels: Record<string, string> = {
  "New Year's Day": "元旦",
  "Release of GCE O-Level results": "公布 GCE O-Level 成绩",
  "Hari Raya Puasa": "开斋节",
  "Day off-in-lieu for Hari Raya Puasa": "开斋节补假",
  "Vesak Day": "卫塞节",
  "Public Holiday for Vesak Day": "卫塞节补假",
  "Youth Day": "青年节",
  "Public Holiday for National Day": "国庆日公共假期",
  "Public Holiday for Deepavali": "屠妖节公共假期",
  "P1 registration: Phase 2B": "小一报名：Phase 2B",
  "P1 registration: Phase 2C Supplementary": "小一报名：Phase 2C Supplementary",
};

const stageLabels: Record<StageFilter, string> = { all: "全部阶段", primary: "小学 / P1", secondary: "中学", postsecondary: "JC / Poly / ITE" };

function localizedTitle(title: string) {
  if (titleLabels[title]) return titleLabels[title];
  const term = title.match(/^Term ([1-4]) \((.+)\)$/);
  if (term) return `第 ${term[1]} 学段 · ${term[2].replaceAll("MK, ", "MK、").replaceAll("Primary & Secondary", "小学与中学").replaceAll("Post-secondary", "后中学")}`;
  const holiday = title.match(/^Term ([1-4]) school holidays \((.+)\)$/);
  if (holiday) return `第 ${holiday[1]} 学段假期 · ${holiday[2].replaceAll("MK, ", "MK、").replaceAll("Primary & Secondary", "小学与中学").replaceAll("Post-secondary", "后中学")}`;
  if (title.startsWith("GIRO deduction - School bill")) return "学校费用扣款安排";
  if (title.startsWith("GIRO deduction - MOE bill")) return "MOE 费用扣款安排";
  return title;
}

function categoryLabel(category?: string) {
  return category ? categoryLabels[category] ?? category : "其他安排";
}

function categoryTone(category?: string) {
  if (category === "National exams") return "action";
  if (category === "School terms" || category === "School holidays") return "school";
  if (category === "GIRO deductions") return "family";
  return "official";
}

function dateValue(value: string) {
  return new Date(`${value}T00:00:00`);
}

function formatDate(value: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Intl.DateTimeFormat("zh-SG", options).format(dateValue(value));
}

function formatRange(event: CalendarEvent) {
  const start = formatDate(event.eventStart);
  if (!event.eventEnd || event.eventEnd === event.eventStart) return start;
  return `${start} – ${formatDate(event.eventEnd)}`;
}

function matchesStage(event: CalendarEvent, stage: StageFilter) {
  if (stage === "all") return true;
  const text = [...event.tags, ...event.educationLevels].join(" ").toLowerCase();
  if (stage === "primary") return text.includes("primary") || text.includes("kindergarten");
  if (stage === "secondary") return text.includes("secondary");
  return text.includes("post-secondary") || text.includes("post secondary");
}

function monthName(year: number, month: number) {
  return new Intl.DateTimeFormat("zh-SG", { month: "long" }).format(new Date(year, month, 1));
}

function calendarCells(year: number, month: number) {
  const firstDay = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((firstDay + days) / 7) * 7 }, (_, index) => {
    const day = index - firstDay + 1;
    return day > 0 && day <= days ? day : null;
  });
}

function dayKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function eventStartsOn(event: CalendarEvent, key: string) {
  return event.eventStart === key;
}

export function PublicAcademicTimeline({ events, year, today }: Readonly<{ events: CalendarEvent[]; year: number; today: string }>) {
  const [view, setView] = useState<ViewMode>("list");
  const [stage, setStage] = useState<StageFilter>("all");
  const [category, setCategory] = useState("all");
  const [selectedMonth, setSelectedMonth] = useState(() => today.startsWith(`${year}-`) ? Number(today.slice(5, 7)) - 1 : events.length ? dateValue(events[0].eventStart).getMonth() : 0);
  const [selectedDate, setSelectedDate] = useState(() => today.startsWith(`${year}-`) ? today : events[0]?.eventStart ?? `${year}-01-01`);

  const categories = useMemo(() => [...new Set(events.map((event) => event.category).filter(Boolean))].sort(), [events]);
  const visibleEvents = useMemo(() => events.filter((event) => matchesStage(event, stage) && (category === "all" || event.category === category)).sort((a, b) => a.eventStart.localeCompare(b.eventStart)), [category, events, stage]);
  const selectedEvents = useMemo(() => visibleEvents.filter((event) => eventStartsOn(event, selectedDate)), [selectedDate, visibleEvents]);
  const upcomingEvents = visibleEvents.filter((event) => event.eventStart >= today).slice(0, 4);
  const eventByDate = useMemo(() => visibleEvents.reduce<Record<string, CalendarEvent[]>>((result, event) => { (result[event.eventStart] ||= []).push(event); return result; }, {}), [visibleEvents]);
  const cells = useMemo(() => calendarCells(year, selectedMonth), [selectedMonth, year]);

  return <section className={styles.timeline} aria-labelledby="academic-timeline-title">
    <header className={styles.timelineHeader}>
      <div><p className="eyebrow">02 · PUBLIC TIMELINE</p><h2 id="academic-timeline-title">把重要日期放进真实生活</h2><p>官方节点、学校安排和家庭下一步，按新加坡时间集中查看；公开页面不要求登录。</p></div>
      <div className={styles.headerNote}><CalendarBlank size={28} weight="duotone" /><strong>{visibleEvents.length} 个可查看节点</strong><small>{year} 年 · {stageLabels[stage]}</small></div>
    </header>

    <div className={styles.controls}>
      <div className={styles.viewSwitch} role="tablist" aria-label="时间线视图"><button type="button" role="tab" aria-selected={view === "list"} className={view === "list" ? styles.activeTab : ""} onClick={() => setView("list")}><ListBullets size={16} />列表</button><button type="button" role="tab" aria-selected={view === "month"} className={view === "month" ? styles.activeTab : ""} onClick={() => setView("month")}><CalendarBlank size={16} />月历</button></div>
      <div className={styles.yearControl}>{year > 2020 ? <Link href={`/calendar?year=${year - 1}`} aria-label="上一年"><ArrowLeft size={16} /></Link> : <span aria-disabled="true" aria-label="没有更早年份"><ArrowLeft size={16} /></span>}<strong>{year} 年</strong>{year < 2030 ? <Link href={`/calendar?year=${year + 1}`} aria-label="下一年"><ArrowRight size={16} /></Link> : <span aria-disabled="true" aria-label="没有更晚年份"><ArrowRight size={16} /></span>}</div>
      <label className={styles.filter}><Funnel size={16} /><span>阶段</span><select value={stage} onChange={(event) => setStage(event.target.value as StageFilter)}>{Object.entries(stageLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label className={styles.filter}><span>类别</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">全部类别</option>{categories.map((item) => <option value={item} key={item}>{categoryLabel(item)}</option>)}</select></label>
    </div>

    <div className={styles.legend}><span className={styles.officialDot}>官方日期</span><span className={styles.schoolDot}>学校安排</span><span className={styles.actionDot}>需要行动</span><span className={styles.familyDot}>家庭提醒</span></div>

    <div className={styles.timelineLayout}>
      <div className={styles.mainView}>
        {view === "month" ? <div className={styles.monthView}>
          <div className={styles.monthRail}>{Array.from({ length: 12 }, (_, month) => <button type="button" className={month === selectedMonth ? styles.monthActive : ""} onClick={() => setSelectedMonth(month)} key={month}>{monthName(year, month)}</button>)}</div>
          <div className={styles.monthGrid}><div className={styles.weekdays}>{["日", "一", "二", "三", "四", "五", "六"].map((day) => <span key={day}>周{day}</span>)}</div>{cells.map((day, index) => { const key = day ? dayKey(year, selectedMonth, day) : `empty-${index}`; const dayEvents = day ? eventByDate[key] ?? [] : []; const selected = key === selectedDate; return <button className={`${styles.dayCell} ${selected ? styles.daySelected : ""}`} type="button" disabled={!day} onClick={() => day && setSelectedDate(key)} key={key}>{day && <><strong>{day}</strong>{dayEvents.slice(0, 2).map((event) => <span className={`${styles.dayEvent} ${styles[categoryTone(event.category)]}`} key={event.id}>{localizedTitle(event.title)}</span>)}{dayEvents.length > 2 && <small>+{dayEvents.length - 2} 项</small>}</>}</button>; })}</div>
          <div className={styles.selectedDay}><div className={styles.selectedDayHeading}><div><p className="eyebrow">SELECTED DAY</p><h3>{formatDate(selectedDate, { month: "long", day: "numeric", weekday: "long" })}</h3></div><span>{selectedEvents.length} 项</span></div>{selectedEvents.length ? <EventList events={selectedEvents} onSelect={setSelectedDate} /> : <p className={styles.emptyDay}>这一天暂时没有符合当前筛选的节点。</p>}</div>
        </div> : <ListView events={visibleEvents} onSelect={setSelectedDate} />}
        {visibleEvents.length === 0 && <div className={styles.emptyState}><Sparkle size={24} /><div><strong>当前筛选没有日期</strong><p>保留阶段，或者切换类别；系统不会默默放宽条件。</p></div></div>}
      </div>

      <aside className={styles.sideView}>
        <section className={styles.nextCard}><div className={styles.sideHeading}><div><p className="eyebrow">03 · COMING UP</p><h2>近期需要留意</h2></div><Clock size={22} weight="duotone" /></div>{upcomingEvents.length ? <EventList events={upcomingEvents} onSelect={(date) => { setSelectedDate(date); setSelectedMonth(dateValue(date).getMonth()); }} compact /> : <p className={styles.emptySide}>当前筛选没有未来节点。</p>}</section>
        <section className={styles.reminderCard}><Bell size={21} weight="duotone" /><div><h2>提醒从这里开始</h2><p>公开查看不需要开启通知。登录后可以保存阶段、订阅变化，并把日期和家庭计划放在一起。</p><Link href={`/login?next=${encodeURIComponent(`/calendar?year=${year}`)}`}>登录设置提醒 <ArrowRight size={15} /></Link></div></section>
        <section className={styles.nextActionCard}><MapTrifold size={22} weight="duotone" /><p className="eyebrow">NEXT STEP</p><h2>把日期和路径接起来</h2><p>先查看当前阶段的升学路径，再把报名、考试和学校比较安排到同一条时间线上。</p><div><Link href="/pathways">查看升学路径 <ArrowRight size={15} /></Link><Link href="/schools">找学校 <GraduationCap size={15} /></Link></div></section>
      </aside>
    </div>
  </section>;
}

function EventList({ events, onSelect, compact = false }: { events: CalendarEvent[]; onSelect: (date: string) => void; compact?: boolean }) {
  return <div className={compact ? styles.eventListCompact : styles.eventList}>{events.map((event) => <button type="button" className={styles.eventRow} onClick={() => onSelect(event.eventStart)} key={event.id}><span className={`${styles.eventMarker} ${styles[categoryTone(event.category)]}`}><CalendarBlank size={compact ? 15 : 17} /></span><span className={styles.eventBody}><strong>{localizedTitle(event.title)}</strong><small>{formatRange(event)} · {categoryLabel(event.category)}</small></span><ArrowRight size={15} /></button>)}</div>;
}

function ListView({ events, onSelect }: { events: CalendarEvent[]; onSelect: (date: string) => void }) {
  const groups = events.reduce<Record<string, CalendarEvent[]>>((result, event) => { const key = event.eventStart.slice(0, 7); (result[key] ||= []).push(event); return result; }, {});
  const keys = Object.keys(groups).sort();
  return <div className={styles.listView}>{keys.map((key) => { const [year, month] = key.split("-").map(Number); return <section className={styles.monthGroup} key={key}><header><div><p className="eyebrow">{year}</p><h3>{monthName(year, month - 1)}</h3></div><span>{groups[key].length} 项</span></header><EventList events={groups[key]} onSelect={onSelect} /></section>; })}</div>;
}
