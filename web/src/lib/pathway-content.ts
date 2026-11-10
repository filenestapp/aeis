import type { Locale } from "./locale";
import { pathwayContent as english } from "./pathway-content.en-SG";
import { pathwayContent as chinese } from "./pathway-content.zh-SG";

export const pathwayStageKeys = ["primary", "secondary", "postsecondary", "tertiary", "international"] as const;
export type PathwayStageKey = (typeof pathwayStageKeys)[number];

export type Pathway = { title: string; label: string; summary: string; conditions: string[]; outputs: string[]; href: string; action: string; tone: "main" | "alternative" | "challenge" };
export type PathwayStage = { label: string; title: string; current: string; target: string; description: string; checkpoints: string[]; pathways: Pathway[] };

export type PathwayContent = {
  metadata: { title: string; description: string; socialDescription: string; imageAlt: string };
  breadcrumb: { home: string; current: string };
  stages: Record<PathwayStageKey, PathwayStage>;
  hero: { eyebrow: string; title: string; description: string; schools: string; calendar: string; noSignIn: string; noteTitle: string; noteDescription: string };
  directory: { eyebrow: string; title: string; description: string };
  guide: { eyebrow: string; title: string; cards: Array<{ title: string; description: string }> };
  conversion: { eyebrow: string; title: string; description: string; createProfile: string; compare: string };
  faq: { eyebrow: string; title: string; items: Array<{ question: string; answer: string }> };
  explorer: {
    stageRailLabel: string;
    currentViewing: string;
    publicEntry: string;
    mapEyebrow: string;
    openConditions: string;
    selectedEyebrow: string;
    publicExplanation: string;
    confirm: string;
    outputs: string;
    noPromise: string;
    compare: string;
    nextEyebrow: string;
    nextTitle: string;
    checkpoints: [string, string, string];
    calendar: string;
    alternativeTitle: string;
    alternativeDescription: string;
    assess: string;
  };
};

export function getPathwayContent(locale: Locale): PathwayContent {
  return locale === "en-SG" ? english : chinese;
}
