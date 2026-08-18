import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GradingAppealQueue } from "@/components/grading-appeal-queue";
import type { GradingAppeal } from "@/lib/grading-contract";

const appeal: GradingAppeal = {
  id: "appeal-1", studentId: "student-1", gradingReviewId: "review-1", status: "submitted",
  reason: "The second criterion was not fully demonstrated.", requestedScore: 1, reviewScore: 2, reviewMaxScore: 2,
  questionStem: "Explain how you would check a calculation.", createdAt: "2026-08-16T00:00:00Z", updatedAt: "2026-08-16T00:00:00Z",
};

describe("GradingAppealQueue", () => {
  it("claims and accepts an appeal", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ...appeal, status: "in_review" } }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ...appeal, status: "accepted", finalScore: 1 } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<GradingAppealQueue initialAppeals={[appeal]} />);
    await user.click(screen.getByRole("button", { name: "接手复核" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "接受申诉并改分" })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "接受申诉并改分" }));
    await waitFor(() => expect(screen.getByText("已接受")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({ status: "accepted", score: 1 });
  });
});
