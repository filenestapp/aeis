import type { Locale } from "./locale";
import { calendarContent as english } from "./calendar-content.en-SG";
import { calendarContent as chinese } from "./calendar-content.zh-SG";

export type CalendarContent = {
  metadata: { title: string; description: string; socialDescription: string };
  breadcrumb: { home: string; current: string };
  hero: { eyebrow: string; title: string; description: string; pathways: string; schools: string; noSignIn: string; eventCount: (count: number, year: number) => string; eventNote: string };
  trust: { title: string; description: string; signIn: string };
  dateLocale: string;
  categories: Record<string, string>;
  eventTitles: Record<string, string>;
  termLabels: { term: (term: string, detail: string) => string; holiday: (term: string, detail: string) => string; mkSeparator: string; primaryAndSecondary: string; postSecondary: string; giroSchool: string; giroMoe: string };
  stageLabels: Record<string, string>;
  timeline: {
    eyebrow: string;
    title: string;
    description: string;
    visibleCount: (count: number) => string;
    yearStage: (year: number, stage: string) => string;
    viewLabel: string;
    list: string;
    month: string;
    previousYear: string;
    noEarlierYear: string;
    nextYear: string;
    noLaterYear: string;
    year: (year: number) => string;
    stage: string;
    category: string;
    allCategories: string;
    legend: { official: string; school: string; action: string; family: string };
    weekdays: string[];
    moreItems: (count: number) => string;
    selectedDay: string;
    selectedCount: (count: number) => string;
    noEventsOnDay: string;
    empty: { title: string; description: string };
    comingUp: string;
    upcomingTitle: string;
    noUpcoming: string;
    remindersTitle: string;
    remindersDescription: string;
    remindersLink: string;
    nextStep: string;
    connectTitle: string;
    connectDescription: string;
    pathways: string;
    schools: string;
  };
};

export function getCalendarContent(locale: Locale): CalendarContent {
  return locale === "en-SG" ? english : chinese;
}
