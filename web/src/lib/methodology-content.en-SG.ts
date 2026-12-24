import type { MethodologyContent } from "./methodology-content";

export const methodologyContent = {
  metadata: { title: "Methodology | How to read education data", description: "Learn how to read P1 registration, PSLE cut-off references, JC L1R5, CCA rankings, and university IGP data." },
  hero: { eyebrow: "METRICS", title: "How to read education indicators", description: "Data from different education stages does not belong on a single ranking axis. This page explains what each result means and how to read it." },
  sections: [
    { title: "Confirm the measure before comparing", description: "Distance, demand tags, and fit are planning aids. P1, cut-off references, CCA records, and university IGP should each be read according to their own definitions." },
    { title: "P1 registration", description: "For each school, year, and phase, the platform shows vacancies, applicants, places taken, and ballot details. More applicants than places does not mean every applicant was in the same ballot group. All past records predate the Phase 2C rules that start in 2027." },
    { title: "Secondary schools and JCs", description: "Secondary schools use PSLE Achievement Levels; JCs commonly use L1R5. A lower score usually signals stronger entry competition, but programme, affiliation, and posting rules must be read alongside it." },
    { title: "University IGP", description: "IGP is a reference to the distribution of past admission results, not a guaranteed hard cut-off. The platform also shows grade profiles, RP, GPA, and intake where available." },
  ],
} satisfies MethodologyContent;
