import { describe, expect, it } from "vitest";
import { aggregateP1Records, buildDifficultyAssessments, normalizeP1Phase, p1PhaseLabel } from "./school-p1-insights";

describe("P1 historical data", () => {
  it("normalizes the phase labels used by different source years", () => {
    expect(normalizeP1Phase("1")).toBe("1");
    expect(normalizeP1Phase("Phase 2A(1)")).toBe("2A(1)");
    expect(normalizeP1Phase("2C supplementary")).toBe("2C(S)");
    expect(p1PhaseLabel("2C(S)")).toBe("Phase 2C Supplementary");
  });

  it("deduplicates repeated phase rows without inflating demand", () => {
    const result = aggregateP1Records([
      { year: 2025, phase: "2C", vacancy: 43, applicants: 81, takenUp: 43, ballotDetail: "SC<1 76/43" },
      { year: 2025, phase: "2C", vacancy: 43, applicants: 81, takenUp: 43, ballotDetail: "Success rate: 53.09%" },
      { year: 2025, phase: "2B", vacancy: 20, applicants: 62, takenUp: 20 },
    ]);

    expect(result).toHaveLength(2);
    expect(result.find((row) => row.phase === "2C")).toMatchObject({ applicants: 81, vacancy: 43, pressure: 81 / 43, records: 2 });
    expect(result.find((row) => row.phase === "2C")?.ballotDetail).toContain("Success rate");
  });

  it("keeps SC, PR, and international assessments distinct", () => {
    const rows = aggregateP1Records([
      { year: 2024, phase: "1", vacancy: 240, applicants: 132 },
      { year: 2024, phase: "2C", vacancy: 41, applicants: 94 },
      { year: 2024, phase: "3", vacancy: 0, applicants: 0 },
      { year: 2025, phase: "1", vacancy: 240, applicants: 131 },
      { year: 2025, phase: "2C", vacancy: 43, applicants: 81 },
      { year: 2025, phase: "3", vacancy: 0 },
      { year: 2026, phase: "1", vacancy: 240, applicants: 121 },
      { year: 2026, phase: "2A", vacancy: 119, applicants: 136 },
      { year: 2026, phase: "3", vacancy: 0 },
    ]);
    const assessments = buildDifficultyAssessments(rows);
    expect(assessments.find((item) => item.key === "sc")).toMatchObject({ value: "高", comparableYears: 3, totalYears: 3 });
    expect(assessments.find((item) => item.key === "pr")).toMatchObject({ value: "名额高风险", confidence: "低—中" });
    expect(assessments.find((item) => item.key === "international")).toMatchObject({ value: "数据不足", comparableYears: 0 });
  });
});
