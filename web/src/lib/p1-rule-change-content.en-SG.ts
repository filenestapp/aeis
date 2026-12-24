import type { P1RuleChangeContent } from "./p1-rule-change";
import { p1RuleChange as facts, p1RuleChangeSources as sources } from "./p1-rule-change-facts";

export const p1RuleChangeContent: P1RuleChangeContent = {
  eyebrow: "2027 RULE CHANGE",
  title: "Phase 2C rules change from the 2027 exercise",
  intro: "MOE announced a revised P1 Registration Framework on 10 September 2026. Families whose child starts P1 in 2028 will register in 2027 under the new rules.",
  appliesTo: "The new rules did not apply to registration in 2026 or earlier. Every past vacancy, applicant and ballot record on this site predates them.",
  comparisonCaption: "The old rules compared with the rules from 2027",
  comparisonHead: ["Item", "Old rules (2026)", "From the 2027 exercise"],
  comparisonRows: [
    ["Places reserved for Phase 2C", "40 per school", "60 per school; schools with a P1 intake below 180 stay at 40"],
    ["Places reserved for Phase 2B", "20", "20, no change"],
    ["Places left after Phase 2A", "One-third to 2B, two-thirds to 2C", "No change"],
    ["Order when Phase 2C is oversubscribed", "Citizens before PRs, then home-school distance", "No change at most schools; 12 schools move to two tracks"],
    ["Eligibility for Phases 1, 2A, 2B, 2C Supplementary and 3", "—", "No change"],
  ],
  twoTrackTitle: "Two-Track Scheme in Phase 2C at 12 schools",
  twoTrackIntro: "At these schools, public housing makes up less than 40% of homes within 2km. All Phase 2C places, not only the 60 reserved ones, are split equally between two tracks: children living within 2km (≤2km) and children living beyond 2km (>2km).",
  twoTrackSteps: [
    "Distance gives no priority within a track. Living within 1km ranks the same as living 1–2km away.",
    "Citizens in both tracks are admitted first. If citizens outnumber the places in a track, that track is balloted.",
    "Places left in one track after its citizens are admitted go to citizens in the other track.",
    "PRs are considered only after all citizens are admitted. Remaining places are again split equally between the tracks.",
    "If the number of places is odd, the extra place goes to the ≤2km track.",
  ],
  exampleTitle: "MOE's example",
  example: "A school has 60 Phase 2C places, 30 in each track. Among citizen applicants, 40 live within 2km and 25 live beyond 2km. All 25 in the >2km track get a place, the 5 places left move to the ≤2km track, and its 40 applicants ballot for 35 places.",
  schoolListTitle: "The 12 two-track schools",
  schoolListNote: "MOE will review the list periodically and does not expect frequent changes.",
  readingTitle: "Before you use past data",
  reading: [
    "The extra reserved places in 2C come from earlier phases. Phases 2A and 2B may have fewer places than in past years and 2C may have more, so past applicant-to-place ratios do not carry over to 2027.",
    "At the 12 schools, past Phase 2C ballot records such as “SC<1” and “SC1-2” no longer match the groups used from 2027.",
    "MOE will announce the 2027 registration dates. This page does not estimate them.",
  ],
  sourcesTitle: "MOE sources",
  sources: [
    { label: "Press release and FAQ (10 September 2026)", url: sources.pressRelease },
    { label: "Changes to the P1 Registration Framework", url: sources.framework },
    { label: "Annex A: the 12 two-track schools (PDF)", url: sources.schoolList },
    { label: "Annex B: current and revised framework (PDF)", url: sources.overview },
  ],
  checked: `Checked on ${facts.checkedOn}`,
  schoolNote: {
    title: "P1 registration rules change from 2027",
    allSchools: "From the 2027 exercise (P1 in 2028), most schools reserve 60 places for Phase 2C instead of 40, so past ratios are only a rough guide.",
    twoTrack: "From the 2027 exercise (P1 in 2028), this school uses the Phase 2C Two-Track Scheme: places are split equally between applicants living within and beyond 2km, with no distance priority inside a track. Past 2C distance ballots do not apply to the new rules.",
    link: "See the 2027 rules",
  },
};
