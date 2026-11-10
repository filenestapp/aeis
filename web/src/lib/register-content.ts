import type { Locale } from "./locale";
import { registerContent as english } from "./register-content.en-SG";
import { registerContent as chinese } from "./register-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? Item[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type RegisterContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getRegisterContent(locale: Locale): RegisterContent {
  return locale === "en-SG" ? english : chinese;
}
