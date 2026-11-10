import type { Locale } from "./locale";
import { contentPageContent as english } from "./content-page-content.en-SG";
import { contentPageContent as chinese } from "./content-page-content.zh-SG";

export function getContentPageContent(locale: Locale) {
  return locale === "en-SG" ? english : chinese;
}
