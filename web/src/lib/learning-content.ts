import type { Locale } from "./locale";
import { learningContent as english } from "./learning-content.en-SG";
import { learningContent as chinese } from "./learning-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? readonly WidenValue<Item>[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type LearningContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getLearningContent(locale: Locale): LearningContent {
  return locale === "en-SG" ? english : chinese;
}
