import type { Locale } from "./locale";
import { questionBankContent as english } from "./question-bank-content.en-SG";
import { questionBankContent as chinese } from "./question-bank-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? readonly WidenValue<Item>[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : Value extends number
      ? number
    : string;

export type QuestionBankContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getQuestionBankContent(locale: Locale): QuestionBankContent {
  return locale === "en-SG" ? english : chinese;
}
