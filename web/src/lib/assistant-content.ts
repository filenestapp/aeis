import type { Locale } from "./locale";
import { assistantContent as english } from "./assistant-content.en-SG";
import { assistantContent as chinese } from "./assistant-content.zh-SG";

export function getAssistantContent(locale: Locale) {
  return locale === "en-SG" ? english : chinese;
}
