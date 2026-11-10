import type { Locale } from "./locale";
import { planHomeContent as english } from "./plan-home-content.en-SG";
import { planHomeContent as chinese } from "./plan-home-content.zh-SG";

type WidenValue<Value> = Value extends Record<string, unknown>
  ? { [Key in keyof Value]: WidenValue<Value[Key]> }
  : string;

export type PlanHomeContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getPlanHomeContent(locale: Locale): PlanHomeContent {
  return locale === "en-SG" ? english : chinese;
}
