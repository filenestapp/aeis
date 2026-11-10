import { type Locale } from "./locale";
import { footerContent as english } from "./footer-content.en-SG";
import { footerContent as chinese } from "./footer-content.zh-SG";

export function getFooterContent(locale: Locale) {
  return locale === "en-SG" ? english : chinese;
}
