import type { Locale } from "./locale";
import { studentOnboardingContent as english } from "./student-onboarding-content.en-SG";
import { studentOnboardingContent as chinese } from "./student-onboarding-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? readonly WidenValue<Item>[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : Value extends (...args: infer Arguments) => infer Result
      ? (...args: Arguments) => Result
      : string;

export type StudentOnboardingContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getStudentOnboardingContent(locale: Locale): StudentOnboardingContent {
  return locale === "en-SG" ? english : chinese;
}
