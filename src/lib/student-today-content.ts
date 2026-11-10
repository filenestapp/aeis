import type { Locale } from "./locale";
import { studentTodayContent as english } from "./student-today-content.en-SG";
import { studentTodayContent as chinese } from "./student-today-content.zh-SG";

type WidenValue<Value> = Value extends Record<string, unknown> ? { [Key in keyof Value]: WidenValue<Value[Key]> } : string;
export type StudentTodayContent = { [Key in keyof typeof chinese]: WidenValue<(typeof chinese)[Key]> };
export function getStudentTodayContent(locale: Locale): StudentTodayContent { return locale === "en-SG" ? english : chinese; }
