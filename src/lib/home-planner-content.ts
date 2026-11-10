import type { Locale } from "./locale";
import { homePlannerContent as english } from "./home-planner-content.en-SG";
import { homePlannerContent as chinese } from "./home-planner-content.zh-SG";

export type StageId = "primary" | "secondary" | "polytechnic" | "university";
export type TaskId = "find" | "compare" | "admissions" | "path";

type AnswerPoint = { title: string; description: string };
type Answer = { title: string; intro: string; points: AnswerPoint[] };

export type HomePlannerContent = {
  metadata: { title: string; description: string };
  hero: { titleAccent: string; title: string; description: string; updated: string; questionLabel: string; submit: string; commonQuestions: string };
  stages: Record<StageId, { name: string; detail: string }>;
  tasks: Record<TaskId, { label: string; question: string; cardTitle: string; cardDescription: string; note?: string }>;
  answers: Record<TaskId, Answer>;
  answer: { ariaLabel: string; eyebrow: string; answeredQuestion: (question: string) => string; link: string };
  journey: { heading: string; publicNotice: string; current: string };
  preview: {
    heading: (name: string, detail: string) => string;
    description: string;
    moreSchools: string;
    typeLabel: string;
    tableLabel: string;
    tabs: { all: string; boys: string; girls: string; mixed: string };
    columns: string[];
    school: string;
    compare: string;
    compared: string;
    noData: string;
    disclaimer: string;
    compareSelected: (count: number) => string;
    reference: (value: number) => string;
    referenceUnavailable: string;
    gender: { boys: string; girls: string; coed: string; pending: string };
    pending: string;
  };
  profile: { title: string; description: string; benefits: string[]; create: string; existing: string; login: string; imageAlt: string };
  trust: { ariaLabel: string; items: Array<{ title: string; description: string }> };
  information: { eyebrow: string; title: string; description: string; faqEyebrow: string; faqTitle: string; faq: Array<{ question: string; answer: string }> };
  taskKeywords: Record<TaskId, string[]>;
};

export function getHomePlannerContent(locale: Locale): HomePlannerContent {
  return locale === "en-SG" ? english : chinese;
}
