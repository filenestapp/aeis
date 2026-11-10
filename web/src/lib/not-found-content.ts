import type { Locale } from "./locale";
import { notFoundContent as english } from "./not-found-content.en-SG";
import { notFoundContent as chinese } from "./not-found-content.zh-SG";

export type NotFoundContent = { title: string; body: string; action: string };

export function getNotFoundContent(locale: Locale): NotFoundContent {
  return locale === "en-SG" ? english : chinese;
}
