import type { Locale } from "./locale";
import { familyContent as english } from "./family-content.en-SG";
import { familyContent as chinese } from "./family-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? readonly WidenValue<Item>[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type FamilyContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getFamilyContent(locale: Locale): FamilyContent {
  return locale === "en-SG" ? english : chinese;
}
