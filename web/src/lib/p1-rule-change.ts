import type { Locale } from "./locale";
import { p1RuleChangeContent as english } from "./p1-rule-change-content.en-SG";
import { p1RuleChangeContent as chinese } from "./p1-rule-change-content.zh-SG";

export type P1RuleChangeContent = {
  eyebrow: string;
  title: string;
  intro: string;
  appliesTo: string;
  comparisonCaption: string;
  comparisonHead: [string, string, string];
  comparisonRows: [string, string, string][];
  twoTrackTitle: string;
  twoTrackIntro: string;
  twoTrackSteps: string[];
  exampleTitle: string;
  example: string;
  schoolListTitle: string;
  schoolListNote: string;
  readingTitle: string;
  reading: string[];
  sourcesTitle: string;
  sources: { label: string; url: string }[];
  checked: string;
  schoolNote: { title: string; allSchools: string; twoTrack: string; link: string };
};

export function getP1RuleChangeContent(locale: Locale): P1RuleChangeContent {
  return locale === "en-SG" ? english : chinese;
}
