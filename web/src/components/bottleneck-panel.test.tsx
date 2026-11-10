import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BottleneckPanel } from "@/components/bottleneck-panel";
import type { StudentGrowth } from "@/lib/growth-contract";

const growth: StudentGrowth = {
  status: "action_required",
  gaps: [],
  bottlenecks: [{
    id: "b-1", goalId: "g-1", gapId: "gap-1", category: "decision_uncertainty", state: "active", rank: "primary",
    impact: "high", urgency: "medium", controllability: "high", evidenceWeight: 0.35,
    priorityReason: "Subject-level evidence is missing.", hypothesis: "Subject-level diagnostics are not recorded.", evidence: [], updatedAt: "2026-08-16T00:00:00Z",
  }],
  activeBottleneck: undefined,
  intervention: { id: "i-1", bottleneckId: "b-1", status: "active", title: "growth.subject_diagnostic", hypothesis: "Subject-level diagnostics are not recorded.", objective: "Collect evidence.", successCriteria: "Three tasks complete.", reassessment: "Review after tasks.", fallback: "Ask an educator.", loadMinutes: 50, owner: "student", updatedAt: "2026-08-16T00:00:00Z" },
  tasks: [{ id: "t-1", goalId: "g-1", bottleneckId: "b-1", interventionId: "i-1", position: 1, taskType: "diagnostic", title: "growth.diagnostic.profile", description: "Confirm evidence.", status: "todo", estimatedMinutes: 10, owner: "student", successCriteria: "Confirmed.", metadata: { code: "growth.diagnostic.profile" }, updatedAt: "2026-08-16T00:00:00Z" }],
};

describe("BottleneckPanel", () => {
  it("renders an explicit uncertainty state and updates a diagnostic task", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { ...growth, activeBottleneck: growth.bottlenecks[0], tasks: [{ ...growth.tasks[0], status: "completed", completedAt: "2026-08-16T00:01:00Z", updatedAt: "2026-08-16T00:02:00Z" }] } }), {
      status: 200, headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<BottleneckPanel studentId="student-1" initialGrowth={{ ...growth, activeBottleneck: growth.bottlenecks[0] }} />);

    expect(screen.getAllByText("决策不确定性").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "标记完成" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/tasks/t-1", expect.objectContaining({ method: "PATCH" })));
    expect(screen.getAllByText(/已完成/).length).toBeGreaterThan(0);
  });

  it("shows when diagnostic evidence is collected without inventing a new bottleneck", () => {
    render(<BottleneckPanel studentId="student-1" initialGrowth={{ ...growth, status: "evidence_collected", activeBottleneck: undefined, intervention: undefined }} />);
    expect(screen.getAllByText("分科证据已收集").length).toBeGreaterThan(0);
  });
});
