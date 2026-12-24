/**
 * Facts from MOE's 10 Sep 2026 announcement of the revised P1 Registration
 * Framework, checked against the pages below on 24 Dec 2026. Change a number
 * here only together with its MOE source.
 */
export const p1RuleChange = {
  announcedOn: "2026-09-10",
  checkedOn: "2026-12-24",
  /** First registration exercise under the new rules, and the P1 year it is for. */
  exerciseYear: 2027,
  entryYear: 2028,
  reserved2C: { before: 40, after: 60 },
  reserved2B: 20,
  /** Schools with a P1 intake below this keep the earlier 40 reserved places. */
  smallIntakeBelow: 180,
  twoTrackDistanceKm: 2,
  /** Two-track schools: public housing is below this share of homes within 2km. */
  publicHousingBelowPercent: 40,
} as const;

export const p1RuleChangeSources = {
  pressRelease: "https://www.moe.gov.sg/news/press-releases/20260910-enhancing-the-primary-one-registration-framework-for-greater-access-and-inclusivity",
  framework: "https://www.moe.gov.sg/primary/p1-registration/changes-to-p1-registration-framework",
  schoolList: "https://www.moe.gov.sg/media/newsroom/news/press/2026/b0d58e7a-5220-49b9-bc9c-a7f783a4f510.pdf",
  overview: "https://www.moe.gov.sg/media/newsroom/news/press/2026/b1583b80-bad7-4cbe-8818-f096554fa661.pdf",
} as const;

/** Annex A of the press release, in MOE's order and spelling. */
export const twoTrackSchools = [
  "Anglo-Chinese School (Junior)",
  "Anglo-Chinese School (Primary)",
  "CHIJ (Katong) Primary",
  "Methodist Girls' School (Primary)",
  "Nanyang Primary School",
  "Ngee Ann Primary School",
  "Pei Hwa Presbyterian Primary School",
  "Raffles Girls' Primary School",
  "Singapore Chinese Girls' Primary School",
  "St. Margaret's School (Primary)",
  "Tanjong Katong Primary School",
  "Tao Nan School",
] as const;

function nameKey(name: string) {
  return name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const twoTrackKeys = new Set<string>(twoTrackSchools.map(nameKey));

/** Matches a school name regardless of case, punctuation and apostrophe style. */
export function isTwoTrackSchool(name: string) {
  return twoTrackKeys.has(nameKey(name));
}
