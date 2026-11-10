import type { Locale } from "./locale";
import { oneMapContent as english } from "./one-map-content.en-SG";
import { oneMapContent as chinese } from "./one-map-content.zh-SG";

type WidenOneMapValue<Value> = Value extends (...args: infer Arguments) => infer Result
  ? (...args: Arguments) => Result
  : Value extends Record<string, unknown>
    ? { [Key in keyof Value]: string }
    : string;

export type OneMapContent = { [Key in keyof typeof chinese]: WidenOneMapValue<(typeof chinese)[Key]> };
export type OneMapRouteType = keyof OneMapContent["routeType"];

export function getOneMapContent(locale: Locale): OneMapContent {
  return locale === "en-SG" ? english : chinese;
}
