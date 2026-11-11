import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SchoolComparison } from "@/components/school-comparison";
import type { SchoolDetail } from "@/lib/api";

const detail = (slug: string, name: string, cutoff: number): SchoolDetail => ({
  data: { id: cutoff, slug, name, level: "secondary", planningArea: "Bishan", ownershipType: "GOVERNMENT SCHOOL", gender: "CO-ED SCHOOL", postalCode: "570000", cutoffSummary: { academicYear: "2025", scoreSystem: "PSLE_AL", items: [{ stream: "PG3", low: cutoff, high: cutoff + 2 }] } },
  cutoffs: [{ academicYear: "2025", stage: "secondary", programme: "Integrated Programme", stream: "PG3", affiliation: "Non-affiliated", scoreSystem: "PSLE_AL", scoreLow: cutoff, scoreHigh: cutoff + 2 }],
  p1Registration: [{ year: 2025, phase: "2C", vacancy: 10 }],
  ccaOutcomes: [], ccaRankings: [{ rankingYear: 2024, level: "secondary", category: "Track", rank: 3 }], subjects: [], currentCCAs: [{ dataYear: 2025, schoolSection: "Secondary", grouping: "sports", genericName: "Track", customizedName: "Track" }], programmes: [], nsgEvents: [], performanceInsights: [],
});

describe("SchoolComparison", () => {
  it("asks for two schools before rendering a comparison", () => {
    render(<SchoolComparison schools={[detail("one", "School One", 10)]} />);
    expect(screen.getByRole("heading", { name: "先选择至少两所学校" })).toBeInTheDocument();
  });

  it("renders shared metrics and explicit missing values for selected schools", () => {
    render(<SchoolComparison schools={[detail("one", "School One", 10), detail("two", "School Two", 12)]} />);
    expect(screen.getByRole("heading", { name: "并列结果" })).toBeInTheDocument();
    expect(screen.getByText("School One")).toBeInTheDocument();
    expect(screen.getByText("School Two")).toBeInTheDocument();
    expect(screen.getByText("P1 数据记录")).toBeInTheDocument();
    expect(screen.getByText("能不能进")).toBeInTheDocument();
    expect(screen.getAllByText("PG3 10–12")).toHaveLength(1);
    expect(screen.getAllByText("2025 PSLE AL")).toHaveLength(2);
    expect(screen.getAllByText("政府学校")).toHaveLength(2);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
