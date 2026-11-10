import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GradingReviewQueue } from "@/components/grading-review-queue";
import type { GradingReview } from "@/lib/grading-contract";

const review: GradingReview = {
  id: "review-1", studentId: "student-1", attemptId: "attempt-1", gradingRunId: "grading-1", status: "queued",
  reason: "This answer uses a rubric and must be reviewed before it can affect mastery.", nodeKey: "multi-step-reasoning",
  questionStem: "Explain how you would check a calculation.", response: { value: "I estimate first." }, finalMaxScore: 2,
  proposedScore: 1, proposedResult: { source: "heuristic_rubric_proposal", score: 1, maxScore: 2, confidence: 0.4, feedback: "请人工确认证据。", criteria: [{ id: "method", criterion: "说明方法", score: 1, maxScore: 1, status: "met", evidence: "答案提到 estimate。" }] },
  createdAt: "2026-08-16T00:00:00Z", updatedAt: "2026-08-16T00:00:00Z",
};

describe("GradingReviewQueue", () => {
  it("claims a queued review and resolves it with a bounded score", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ...review, status: "in_review" } }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ...review, status: "approved", finalScore: 2 } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<GradingReviewQueue initialReviews={[review]} />);
    expect(screen.getByText("预评分草稿（必须人工确认）")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "接手复核" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "通过并计入掌握度" })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "通过并计入掌握度" }));
    await waitFor(() => expect(screen.getByText("已通过")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({ status: "approved", score: 2 });
  });
});
