import type { Locale } from "./locale";
import { learningFeedbackContent as english } from "./learning-feedback-content.en-SG";
import { learningFeedbackContent as chinese } from "./learning-feedback-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? readonly WidenValue<Item>[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type LearningFeedbackContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getLearningFeedbackContent(locale: Locale): LearningFeedbackContent {
  return locale === "en-SG" ? english : chinese;
}
