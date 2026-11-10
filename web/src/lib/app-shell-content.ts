import type { Locale } from "./locale";
import { appShellContent as english } from "./app-shell-content.en-SG";
import { appShellContent as chinese } from "./app-shell-content.zh-SG";

type WidenValue<Value> = Value extends readonly (infer Item)[]
  ? Item[]
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: WidenValue<Value[Key]> }
    : string;

export type AppShellContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };

export function getAppShellContent(locale: Locale): AppShellContent {
  return locale === "en-SG" ? english : chinese;
}
