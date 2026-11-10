import { describe, expect, it } from "vitest";
import type { Cutoff } from "./api";
import { buildSecondaryCutoffAssessment } from "./secondary-cutoff-assessment";

function cutoff(overrides: Partial<Cutoff>): Cutoff {
  return {
    academicYear: "2025",
    stage: "secondary",
    programme: "Secondary",
    stream: "O-LEVEL",
    affiliation: "",
    scoreSystem: "PSLE_AL",
    ...overrides,
  };
}

describe("buildSecondaryCutoffAssessment", () => {
  it("uses the latest continuous path for the recent-three-year assessment", () => {
    const rows = [
      cutoff({ academicYear: "2021", scoreLow: 13, scoreHigh: 13 }),
      cutoff({ academicYear: "2022", scoreLow: 13, scoreHigh: 13 }),
      cutoff({ academicYear: "2023", scoreLow: 14, scoreHigh: 14 }),
      cutoff({ academicYear: "2024", scoreLow: 12, scoreHigh: 12 }),
      cutoff({ academicYear: "2025", scoreLow: 13, scoreHigh: 13 }),
      cutoff({ academicYear: "2026", stream: "PG3", scoreLow: 13, scoreHigh: 13 }),
    ];

    const assessment = buildSecondaryCutoffAssessment(rows);

    expect(assessment?.comparableYears).toEqual([2023, 2024, 2025]);
    expect(assessment?.excludedRecentYears).toEqual([2021, 2022, 2026]);
    expect(assessment?.trend).toBe("tightening");
    expect(assessment?.trendDelta).toBe(-1);
    expect(assessment?.confidence).toBe("high");
    expect(assessment?.forecast?.low).toBeCloseTo(12.5);
    expect(assessment?.forecast?.high).toBeCloseTo(12.5);
  });

  it("does not mix non-secondary or non-PSLE AL rows into the assessment", () => {
    const assessment = buildSecondaryCutoffAssessment([
      cutoff({ academicYear: "2024", scoreLow: 12, scoreHigh: 12 }),
      cutoff({ academicYear: "2025", scoreLow: 13, scoreHigh: 13 }),
      cutoff({ academicYear: "2026", scoreLow: 14, scoreHigh: 14, scoreSystem: "O_LEVEL" }),
      cutoff({ academicYear: "2026", scoreLow: 8, scoreHigh: 8, stage: "jc" }),
    ]);

    expect(assessment?.comparableYears).toEqual([2024, 2025]);
    expect(assessment?.latestDataYear).toBe(2025);
    expect(assessment?.forecast).toEqual({ low: 14, high: 14 });
    expect(assessment?.trend).toBe("loosening");
  });

  it("returns no assessment when there are no usable secondary AL observations", () => {
    expect(buildSecondaryCutoffAssessment([
      cutoff({ stage: "primary" }),
      cutoff({ scoreSystem: "O_LEVEL" }),
      cutoff({ scoreLow: undefined, scoreHigh: undefined }),
    ])).toBeUndefined();
  });
});
