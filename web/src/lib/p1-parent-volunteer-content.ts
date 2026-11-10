import type { Locale } from "./locale";
import { p1ParentVolunteerContent as english } from "./p1-parent-volunteer-content.en-SG";
import { p1ParentVolunteerContent as chinese } from "./p1-parent-volunteer-content.zh-SG";

export type P1ParentVolunteerContent = {
  eyebrow: string;
  title: string;
  description: string;
  backLabel: string;
  schoolLabel: string;
  areaLabel: string;
  hoursLabel: string;
  detailsLabel: string;
  hoursValue: (hours: number) => string;
  noHours: string;
  searchLabel: string;
  searchPlaceholder: string;
  allAreas: string;
  rowCount: (count: number) => string;
  totalLabel: string;
  totalValue: (count: number) => string;
  filteredCount: (count: number) => string;
  note: string;
  noData: string;
};

export function getP1ParentVolunteerContent(locale: Locale): P1ParentVolunteerContent {
  return locale === "en-SG" ? english : chinese;
}
