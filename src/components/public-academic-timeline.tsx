"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Bell, CalendarBlank, Clock, Funnel, GraduationCap, ListBullets, MapTrifold, Sparkle } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import type { CalendarEvent } from "@/lib/api";
import { getCalendarContent, type CalendarContent } from "@/lib/calendar-content";
import { localizedPath } from "@/lib/locale";
import styles from "./public-academic-timeline.module.css";

type ViewMode = "month" | "list";
type StageFilter = "all" | "primary" | "secondary" | "postsecondary";

function localizedTitle(title: string, content: CalendarContent) {
  if (content.eventTitles[title]) return content.eventTitles[title];
  const term = title.match(/^Term ([1-4]) \((.+)\)$/);
  const detail = (value: string) => value.replaceAll("MK, ", `MK${content.termLabels.mkSeparator}`).replaceAll("Primary & Secondary", content.termLabels.primaryAndSecondary).replaceAll("Post-secondary", content.termLabels.postSecondary);
  if (term) return content.termLabels.term(term[1], detail(term[2]));
  const holiday = title.match(/^Term ([1-4]) school holidays \((.+)\)$/);
  if (holiday) return content.termLabels.holiday(holiday[1], detail(holiday[2]));
  if (title.startsWith("GIRO deduction - School bill")) return content.termLabels.giroSchool;
  if (title.startsWith("GIRO deduction - MOE bill")) return content.termLabels.giroMoe;
  return title;
}

function categoryLabel(category: string | undefined, content: CalendarContent) {
  return category ? content.categories[category] ?? category : content.timeline.allCategories;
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

function formatDate(value: string, content: CalendarContent, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Intl.DateTimeFormat(content.dateLocale, options).format(dateValue(value));
}

function formatRange(event: CalendarEvent, content: CalendarContent) {
  const start = formatDate(event.eventStart, content);
  if (!event.eventEnd || event.eventEnd === event.eventStart) return start;
  return `${start} – ${formatDate(event.eventEnd, content)}`;
}

function matchesStage(event: CalendarEvent, stage: StageFilter) {
  if (stage === "all") return true;
  const text = [...event.tags, ...event.educationLevels].join(" ").toLowerCase();
  if (stage === "primary") return text.includes("primary") || text.includes("kindergarten");
  if (stage === "secondary") return text.includes("secondary");
  return text.includes("post-secondary") || text.includes("post secondary");
}

function monthName(year: number, month: number, content: CalendarContent) {
  return new Intl.DateTimeFormat(content.dateLocale, { month: "long" }).format(new Date(year, month, 1));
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
  const locale = useLocale();
  const content = getCalendarContent(locale);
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
      <div><p className="eyebrow">{content.timeline.eyebrow}</p><h2 id="academic-timeline-title">{content.timeline.title}</h2><p>{content.timeline.description}</p></div>
      <div className={styles.headerNote}><CalendarBlank size={28} weight="duotone" /><strong>{content.timeline.visibleCount(visibleEvents.length)}</strong><small>{content.timeline.yearStage(year, content.stageLabels[stage])}</small></div>
    </header>

    <div className={styles.controls}>
      <div className={styles.viewSwitch} role="tablist" aria-label={content.timeline.viewLabel}><button type="button" role="tab" aria-selected={view === "list"} className={view === "list" ? styles.activeTab : ""} onClick={() => setView("list")}><ListBullets size={16} />{content.timeline.list}</button><button type="button" role="tab" aria-selected={view === "month"} className={view === "month" ? styles.activeTab : ""} onClick={() => setView("month")}><CalendarBlank size={16} />{content.timeline.month}</button></div>
      <div className={styles.yearControl}>{year > 2020 ? <Link href={localizedPath(locale, `/calendar?year=${year - 1}`)} aria-label={content.timeline.previousYear}><ArrowLeft size={16} /></Link> : <span aria-disabled="true" aria-label={content.timeline.noEarlierYear}><ArrowLeft size={16} /></span>}<strong>{content.timeline.year(year)}</strong>{year < 2030 ? <Link href={localizedPath(locale, `/calendar?year=${year + 1}`)} aria-label={content.timeline.nextYear}><ArrowRight size={16} /></Link> : <span aria-disabled="true" aria-label={content.timeline.noLaterYear}><ArrowRight size={16} /></span>}</div>
      <label className={styles.filter}><Funnel size={16} /><span>{content.timeline.stage}</span><select value={stage} onChange={(event) => setStage(event.target.value as StageFilter)}>{Object.entries(content.stageLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label className={styles.filter}><span>{content.timeline.category}</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">{content.timeline.allCategories}</option>{categories.map((item) => <option value={item} key={item}>{categoryLabel(item, content)}</option>)}</select></label>
    </div>

    <div className={styles.legend}><span className={styles.officialDot}>{content.timeline.legend.official}</span><span className={styles.schoolDot}>{content.timeline.legend.school}</span><span className={styles.actionDot}>{content.timeline.legend.action}</span><span className={styles.familyDot}>{content.timeline.legend.family}</span></div>

    <div className={styles.timelineLayout}>
      <div className={styles.mainView}>
        {view === "month" ? <div className={styles.monthView}>
          <div className={styles.monthRail}>{Array.from({ length: 12 }, (_, month) => <button type="button" className={month === selectedMonth ? styles.monthActive : ""} onClick={() => setSelectedMonth(month)} key={month}>{monthName(year, month, content)}</button>)}</div>
          <div className={styles.monthGrid}><div className={styles.weekdays}>{content.timeline.weekdays.map((day) => <span key={day}>{day}</span>)}</div>{cells.map((day, index) => { const key = day ? dayKey(year, selectedMonth, day) : `empty-${index}`; const dayEvents = day ? eventByDate[key] ?? [] : []; const selected = key === selectedDate; return <button className={`${styles.dayCell} ${selected ? styles.daySelected : ""}`} type="button" disabled={!day} onClick={() => day && setSelectedDate(key)} key={key}>{day && <><strong>{day}</strong>{dayEvents.slice(0, 2).map((event) => <span className={`${styles.dayEvent} ${styles[categoryTone(event.category)]}`} key={event.id}>{localizedTitle(event.title, content)}</span>)}{dayEvents.length > 2 && <small>{content.timeline.moreItems(dayEvents.length - 2)}</small>}</>}</button>; })}</div>
          <div className={styles.selectedDay}><div className={styles.selectedDayHeading}><div><p className="eyebrow">{content.timeline.selectedDay}</p><h3>{formatDate(selectedDate, content, { month: "long", day: "numeric", weekday: "long" })}</h3></div><span>{content.timeline.selectedCount(selectedEvents.length)}</span></div>{selectedEvents.length ? <EventList content={content} events={selectedEvents} onSelect={setSelectedDate} /> : <p className={styles.emptyDay}>{content.timeline.noEventsOnDay}</p>}</div>
        </div> : <ListView content={content} events={visibleEvents} onSelect={setSelectedDate} />}
        {visibleEvents.length === 0 && <div className={styles.emptyState}><Sparkle size={24} /><div><strong>{content.timeline.empty.title}</strong><p>{content.timeline.empty.description}</p></div></div>}
      </div>

      <aside className={styles.sideView}>
        <section className={styles.nextCard}><div className={styles.sideHeading}><div><p className="eyebrow">{content.timeline.comingUp}</p><h2>{content.timeline.upcomingTitle}</h2></div><Clock size={22} weight="duotone" /></div>{upcomingEvents.length ? <EventList content={content} events={upcomingEvents} onSelect={(date) => { setSelectedDate(date); setSelectedMonth(dateValue(date).getMonth()); }} compact /> : <p className={styles.emptySide}>{content.timeline.noUpcoming}</p>}</section>
        <section className={styles.reminderCard}><Bell size={21} weight="duotone" /><div><h2>{content.timeline.remindersTitle}</h2><p>{content.timeline.remindersDescription}</p><Link href={localizedPath(locale, `/login?next=${encodeURIComponent(`/calendar?year=${year}`)}`)}>{content.timeline.remindersLink} <ArrowRight size={15} /></Link></div></section>
        <section className={styles.nextActionCard}><MapTrifold size={22} weight="duotone" /><p className="eyebrow">{content.timeline.nextStep}</p><h2>{content.timeline.connectTitle}</h2><p>{content.timeline.connectDescription}</p><div><Link href={localizedPath(locale, "/pathways")}>{content.timeline.pathways} <ArrowRight size={15} /></Link><Link href={localizedPath(locale, "/schools")}>{content.timeline.schools} <GraduationCap size={15} /></Link></div></section>
      </aside>
    </div>
  </section>;
}

function EventList({ content, events, onSelect, compact = false }: { content: CalendarContent; events: CalendarEvent[]; onSelect: (date: string) => void; compact?: boolean }) {
  return <div className={compact ? styles.eventListCompact : styles.eventList}>{events.map((event) => <button type="button" className={styles.eventRow} onClick={() => onSelect(event.eventStart)} key={event.id}><span className={`${styles.eventMarker} ${styles[categoryTone(event.category)]}`}><CalendarBlank size={compact ? 15 : 17} /></span><span className={styles.eventBody}><strong>{localizedTitle(event.title, content)}</strong><small>{formatRange(event, content)} · {categoryLabel(event.category, content)}</small></span><ArrowRight size={15} /></button>)}</div>;
}

function ListView({ content, events, onSelect }: { content: CalendarContent; events: CalendarEvent[]; onSelect: (date: string) => void }) {
  const groups = events.reduce<Record<string, CalendarEvent[]>>((result, event) => { const key = event.eventStart.slice(0, 7); (result[key] ||= []).push(event); return result; }, {});
  const keys = Object.keys(groups).sort();
  return <div className={styles.listView}>{keys.map((key) => { const [year, month] = key.split("-").map(Number); return <section className={styles.monthGroup} key={key}><header><div><p className="eyebrow">{year}</p><h3>{monthName(year, month - 1, content)}</h3></div><span>{content.timeline.selectedCount(groups[key].length)}</span></header><EventList content={content} events={groups[key]} onSelect={onSelect} /></section>; })}</div>;
}
