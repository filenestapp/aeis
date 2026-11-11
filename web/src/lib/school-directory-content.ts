import type { Locale } from "./locale";
import { schoolDirectoryContent as english } from "./school-directory-content.en-SG";
import { schoolDirectoryContent as chinese } from "./school-directory-content.zh-SG";

export type SchoolDirectoryContent = {
  metadata: { title: string; description: string };
  breadcrumb: { home: string; schools: string };
  hero: { title: string; description: string; compare: string };
  map: { summary: string; coordinates: (count: number) => string; viewLabel: string; list: string; map: string; empty: string };
  levels: Record<string, string>;
  filters: Array<{ value: string; label: string }>;
  search: { eyebrow: string; title: string; description: string; label: string; placeholder: string; submit: string; stageLabel: string };
  results: {
    eyebrow: string;
    allSchools: string;
    schoolsForLevel: (level: string) => string;
    range: (from: number, to: number, total: number) => string;
    noMatches: string;
    queryMatch: (query: string) => string;
    noSignIn: string;
    publicRecord: string;
    referenceUnavailable: string;
    p1Reference: string;
    pending: string;
    facts: { historicalReference: string; location: string; pathway: string; details: string; integratedProgramme: string; sap: string };
    viewDetails: string;
    addToCompare: string;
    addedToCompare: string;
    comparisonFull: string;
    empty: { title: string; description: string; allSchools: string; clearSearch: string };
    pagination: { label: string; page: (page: number, total: number) => string; previous: string; next: string };
  };
  guide: { eyebrow: string; title: string; description: string; benefits: string[]; create: string; note: string };
  method: { eyebrow: string; title: string; description: string; link: string };
  compareBar: { selected: (count: number) => string; notice: string; clear: string; view: string };
};

export function getSchoolDirectoryContent(locale: Locale): SchoolDirectoryContent {
  return locale === "en-SG" ? english : chinese;
}
