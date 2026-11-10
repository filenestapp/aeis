import type { Locale } from "./locale";
import { loginContent as english } from "./login-content.en-SG";
import { loginContent as chinese } from "./login-content.zh-SG";

type WidenValue<Value> = Value extends readonly unknown[]
  ? readonly string[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type LoginContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getLoginContent(locale: Locale): LoginContent {
  return locale === "en-SG" ? english : chinese;
}
