import type { Locale } from "./locale";
import { planningContent as english } from "./planning-content.en-SG";
import { planningContent as chinese } from "./planning-content.zh-SG";

type WidenValue<Value> = Value extends Record<string, unknown>
  ? { [Key in keyof Value]: WidenValue<Value[Key]> }
  : string;

export type PlanningContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getPlanningContent(locale: Locale): PlanningContent {
  return locale === "en-SG" ? english : chinese;
}
