import { describe, expect, it } from "vitest";

import { formatCutoffSummary } from "./cutoff-summary";
import { schoolLabel } from "./school-labels";

describe("formatCutoffSummary", () => {
  it("labels every range with its posting group, year and scale", () => {
    expect(formatCutoffSummary({ academicYear: "2026", scoreSystem: "PSLE_AL", items: [
      { stream: "PG3", low: 6, high: 9 }, { stream: "PG2", low: 21, high: 21 }, { stream: "PG1", low: 25, high: 26 },
    ] })).toBe("2026 PSLE AL · PG3 6–9 · PG2 21 · PG1 25–26");
  });

  it("shows a single upper bound when no range is published", () => {
    expect(formatCutoffSummary({ academicYear: "2025", scoreSystem: "L1R5", items: [{ stream: "Science", high: 7.5 }] })).toBe("2025 L1R5 · Science 7.5");
  });
});

describe("schoolLabel", () => {
  it("translates MOE codes and keeps unknown values", () => {
    expect(schoolLabel("zh-SG", "ownership", "GOVERNMENT-AIDED SCH")).toBe("政府辅助学校");
    expect(schoolLabel("en-SG", "gender", "BOYS' SCHOOL")).toBe("Boys' school");
    expect(schoolLabel("zh-SG", "gender", "NEW CODE")).toBe("NEW CODE");
    expect(schoolLabel("zh-SG", "session", undefined)).toBeUndefined();
  });
});
