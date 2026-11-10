import type { Locale } from "./locale";
import { guidePageContent as english } from "./guide-page-content.en-SG";
import { guidePageContent as chinese } from "./guide-page-content.zh-SG";

export type GuidePageContent = { home: string; directory: string; updated: string; editor: string; faq: string; readingTip: string; readingTipBody: string; sources: string; methodology: string };

export function getGuidePageContent(locale: Locale): GuidePageContent {
  return locale === "en-SG" ? english : chinese;
}
