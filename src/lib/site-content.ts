import { type Locale } from "./locale";
import { siteContent as english } from "./site-content.en-SG";
import { siteContent as chinese } from "./site-content.zh-SG";

export function getSiteContent(locale: Locale) {
  return locale === "en-SG" ? english : chinese;
}
