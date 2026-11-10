import type { Locale } from "./locale";
import { methodologyContent as english } from "./methodology-content.en-SG";
import { methodologyContent as chinese } from "./methodology-content.zh-SG";

export type MethodologyContent = {
  metadata: { title: string; description: string };
  hero: { eyebrow: string; title: string; description: string };
  sections: Array<{ title: string; description: string }>;
};

export function getMethodologyContent(locale: Locale): MethodologyContent {
  return locale === "en-SG" ? english : chinese;
}
