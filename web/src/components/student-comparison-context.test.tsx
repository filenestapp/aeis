import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SchoolDetail } from "@/lib/api";
import { StudentComparisonContext } from "@/components/student-comparison-context";

const school: SchoolDetail = {
  data: { id: 1, slug: "school-one", name: "School One", level: "secondary" },
  cutoffs: [{ academicYear: "2025", stage: "secondary", programme: "Express", stream: "PG3", affiliation: "Non-affiliated", scoreSystem: "PSLE_AL", scoreLow: 8, scoreHigh: 12 }],
  p1Registration: [], ccaOutcomes: [], ccaRankings: [], subjects: [], currentCCAs: [], programmes: [], nsgEvents: [], performanceInsights: [],
};

describe("StudentComparisonContext", () => {
  it("keeps student context private and explains the comparison using the active profile", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { currentStudentId: "student-1", students: [{ id: "student-1", familyId: "family-1", displayName: "Ari", currentStage: "p6", status: "active", onboardingStatus: "completed", onboardingStep: 5, profileVersion: 1, completeness: { completedGroups: 4, totalGroups: 4, percent: 100 }, fields: { estimated_psle_score: { key: "estimated_psle_score", value: 11 } }, createdAt: "2026-01-01", updatedAt: "2026-01-01" }] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { status: "action_required", gaps: [], bottlenecks: [], activeBottleneck: { category: "academic_knowledge" }, tasks: [] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { plan: { id: "plan-1", studentId: "student-1", goalId: "goal-1", currentVersion: 1, current: { snapshot: {} } } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<StudentComparisonContext schools={[school]} />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "从学生档案看这组选择" })).toBeInTheDocument());
    expect(screen.getByText("小学六年级")).toBeInTheDocument();
    expect(screen.getByText("补强学科知识")).toBeInTheDocument();
    expect(screen.getByText("估算分数在近年参考上沿以内，可继续核对学校要求。")).toBeInTheDocument();
    expect(screen.queryByText("Ari")).not.toBeInTheDocument();
  });

  it("offers sign-in without requesting private data when the session is missing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    render(<StudentComparisonContext schools={[school]} />);
    await waitFor(() => expect(screen.getByRole("link", { name: "登录后查看适配提示" })).toHaveAttribute("href", "/zh-SG/login"));
  });
});
