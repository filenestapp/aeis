import { describe, expect, it } from "vitest";
import { buildP1OverviewAssessment } from "./p1-overview-assessment";

describe("buildP1OverviewAssessment", () => {
  it("uses only the recent three years and the highest comparable phase pressure", () => {
    const assessment = buildP1OverviewAssessment([
      { year: 2023, phase: "2C", vacancy: 50, applicants: 90 },
      { year: 2024, phase: "2C", vacancy: 41, applicants: 94 },
      { year: 2025, phase: "2C", vacancy: 43, applicants: 81 },
      { year: 2026, phase: "2A", vacancy: 119, applicants: 160 },
      { year: 2026, phase: "3", vacancy: 0, applicants: 100 },
    ]);

    expect(assessment.years).toEqual([2024, 2025, 2026]);
    expect(assessment.level).toBe("high");
    expect(assessment.comparableYears).toBe(3);
    expect(assessment.averagePressure).toBeCloseTo((94 / 41 + 81 / 43 + 160 / 119) / 3);
  });

  it("returns insufficient when there are no applicant and vacancy pairs", () => {
    expect(buildP1OverviewAssessment([{ year: 2026, phase: "2C", vacancy: 0 }])).toMatchObject({ level: "insufficient", comparableYears: 0 });
  });
});
