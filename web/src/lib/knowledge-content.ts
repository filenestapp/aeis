import type { Locale } from "./locale";
import { knowledgeContent as english } from "./knowledge-content.en-SG";
import { knowledgeContent as chinese } from "./knowledge-content.zh-SG";

export type KnowledgeTrack = {
  id: string;
  stage: string;
  title: string;
  description: string;
  nextStep: string;
  dataHref: string;
  dataLabel: string;
  guideHref: string;
  guideLabel: string;
  matchPattern: string;
};

export type KnowledgeContent = {
  metadata: { title: string; description: string };
  hero: { eyebrow: string; title: string; description: string };
  journeyLabel: string;
  tracks: KnowledgeTrack[];
  reading: { eyebrow: string; pending: string };
  stagePrefix: (number: number, stage: string) => string;
  note: { title: string; description: string; syllabus: string; methodology: string };
};

export function getKnowledgeContent(locale: Locale): KnowledgeContent {
  return locale === "en-SG" ? english : chinese;
}
