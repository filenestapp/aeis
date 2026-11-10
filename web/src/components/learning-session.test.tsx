import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LearningSessionView } from "@/components/learning-session";
import type { LearningSession } from "@/lib/learning-contract";

const session: LearningSession = {
  id: "session-1", studentId: "student-1", curriculumId: "curriculum-1", sessionType: "diagnostic", subject: "mathematics",
  purpose: "Collect current mathematics evidence", status: "in_progress", plannedMinutes: 4, currentPosition: 1,
  createdAt: "2026-08-16T00:00:00Z", updatedAt: "2026-08-16T00:00:00Z",
  attempts: [{ id: "attempt-1", position: 1, status: "presented", question: { id: "question-1", position: 1, itemType: "mcq", stem: "Which answer is correct?", options: [{ id: "A", label: "6" }], maxScore: 1, estimatedMinutes: 4, difficulty: "easy", nodeTitle: "Ratio modelling" }, updatedAt: "2026-08-16T00:00:00Z" }],
};

describe("LearningSessionView", () => {
  it("reveals a bounded hint and saves a selected answer before submission", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { sessionId: "session-1", status: "graded", score: 1, maxScore: 1, answered: 1, correct: 1, ruleVersion: "test" } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LearningSessionView initialSession={{...session, sessionType:"practice"}} />);

    expect(screen.getByRole("heading", { name: "Which answer is correct?" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /1 级提示/ })[0]);
    expect(screen.getAllByText(/Ratio modelling/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("radio", { name: "A. 6" }));
    await user.click(screen.getByRole("button", { name: "提交答案" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/api/learning/attempts/attempt-1");
    expect(fetchMock.mock.calls[1]?.[0]).toContain("/api/learning/sessions/session-1/submit");
    expect(screen.getByRole("heading", { name: "1 / 1" })).toBeInTheDocument();
  });
});

it("does not expose hints or accept changes after a mock deadline", () => {
  render(<LearningSessionView initialSession={{...session, sessionType:"whole_paper",startedAt:"2000-01-01T00:00:00Z"}} />);
  expect(screen.getByRole("timer")).toHaveTextContent("0:00");
  expect(screen.queryByRole("button",{name:/1 级提示/})).not.toBeInTheDocument();
  expect(screen.getByRole("radio")).toBeDisabled();
});
