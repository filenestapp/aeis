import { type Locale } from "./locale";
import { siteMetadataContent as english } from "./site-metadata-content.en-SG";
import { siteMetadataContent as chinese } from "./site-metadata-content.zh-SG";

export function getSiteMetadataContent(locale: Locale) {
  return locale === "en-SG" ? english : chinese;
}
