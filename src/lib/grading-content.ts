import type { Locale } from "./locale";
import { gradingContent as english } from "./grading-content.en-SG";
import { gradingContent as chinese } from "./grading-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? readonly WidenValue<Item>[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type GradingContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getGradingContent(locale: Locale): GradingContent {
  return locale === "en-SG" ? english : chinese;
}
