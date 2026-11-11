import type { Locale } from "./locale";

// MOE publishes these fields as upper-case English codes. Show them in the
// reader's language and fall back to the original text for anything new.
const zh: Record<string, Record<string, string>> = {
  ownership: {
    "GOVERNMENT SCHOOL": "政府学校",
    "GOVERNMENT-AIDED SCH": "政府辅助学校",
    "INDEPENDENT SCHOOL": "自主学校",
    "SPECIALISED SCHOOL": "专门学校",
    "SPECIALISED INDEPENDENT SCHOOL": "专门自主学校",
  },
  gender: { "BOYS' SCHOOL": "男校", "GIRLS' SCHOOL": "女校", "CO-ED SCHOOL": "男女混合校" },
  session: { "SINGLE SESSION": "全日制", "FULL DAY": "全日制", "DOUBLE SESSION": "上下午班", "AFTERNOON SESSION": "下午班", "MORNING SESSION": "上午班" },
  ccaGroup: {
    "PHYSICAL SPORTS": "体育",
    "UNIFORMED GROUPS": "制服团体",
    "VISUAL AND PERFORMING ARTS": "艺术表演",
    "CLUBS AND SOCIETIES": "学会社团",
    "OTHERS": "其他",
  },
  level: { primary: "小学", secondary: "中学", jc: "初级学院", polytechnic: "理工学院", university: "大学", mixed: "混合学段", ite: "工艺教育学院", arts: "艺术学校", private: "私立 / 培训" },
};

const en: Record<string, Record<string, string>> = {
  ownership: {
    "GOVERNMENT SCHOOL": "Government school",
    "GOVERNMENT-AIDED SCH": "Government-aided school",
    "INDEPENDENT SCHOOL": "Independent school",
    "SPECIALISED SCHOOL": "Specialised school",
    "SPECIALISED INDEPENDENT SCHOOL": "Specialised independent school",
  },
  gender: { "BOYS' SCHOOL": "Boys' school", "GIRLS' SCHOOL": "Girls' school", "CO-ED SCHOOL": "Co-ed school" },
  session: { "SINGLE SESSION": "Single session", "FULL DAY": "Full day", "DOUBLE SESSION": "Double session", "AFTERNOON SESSION": "Afternoon session", "MORNING SESSION": "Morning session" },
  ccaGroup: {
    "PHYSICAL SPORTS": "Sports",
    "UNIFORMED GROUPS": "Uniformed groups",
    "VISUAL AND PERFORMING ARTS": "Visual and performing arts",
    "CLUBS AND SOCIETIES": "Clubs and societies",
    "OTHERS": "Others",
  },
  level: { primary: "Primary", secondary: "Secondary", jc: "Junior college", polytechnic: "Polytechnic", university: "University", mixed: "Mixed levels", ite: "ITE", arts: "Arts school", private: "Private / training" },
};

export type SchoolLabelKind = "ownership" | "gender" | "session" | "ccaGroup" | "level";

export function schoolLabel(locale: Locale, kind: SchoolLabelKind, value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const table = (locale === "en-SG" ? en : zh)[kind];
  return table[value] ?? table[value.trim().toUpperCase()] ?? value;
}
