import type { Locale } from "./locale";
import { subscriptionContent as english } from "./subscription-content.en-SG";
import { subscriptionContent as chinese } from "./subscription-content.zh-SG";

type WidenValue<Value> = Value extends Record<string, unknown> ? { [Key in keyof Value]: WidenValue<Value[Key]> } : string;
export type SubscriptionContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };
export function getSubscriptionContent(locale: Locale): SubscriptionContent { return locale === "en-SG" ? english : chinese; }
