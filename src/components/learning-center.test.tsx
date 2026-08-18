import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LearningCenter } from "@/components/learning-center";
import type { LearningHome, LearningSession } from "@/lib/learning-contract";

const home: LearningHome = { sessions: [], mastery: [], reviewDueCount: 0, availableSubjects: [{ subject: "mathematics", stage: "p6", grade: "primary_6", syllabusVersion: "psle-math-2026" }] };
const session: LearningSession = {
  id: "session-1", studentId: "student-1", curriculumId: "curriculum-1", sessionType: "diagnostic", subject: "mathematics",
  purpose: "Confirm subject-level evidence.", status: "in_progress", plannedMinutes: 4, currentPosition: 1, createdAt: "2026-08-16T00:00:00Z", updatedAt: "2026-08-16T00:00:00Z",
  attempts: [{ id: "attempt-1", position: 1, status: "presented", question: { id: "question-1", position: 1, itemType: "mcq", stem: "Which answer is correct?", options: [{ id: "A", label: "6" }], maxScore: 1, estimatedMinutes: 4, difficulty: "easy" }, updatedAt: "2026-08-16T00:00:00Z" }],
};

describe("LearningCenter", () => {
  it("starts the deterministic math diagnostic from the learning home", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: session }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LearningCenter studentId="student-1" initialHome={home} />);
    await user.click(screen.getByRole("button", { name: "开始数学诊断" }));
    await waitFor(() => expect(screen.getByText("Which answer is correct?")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/students/student-1/learning", expect.objectContaining({ method: "POST" }));
  });

  it("starts targeted practice from a mastery recommendation", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: session }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LearningCenter studentId="student-1" initialHome={{ ...home, recommendedPractice: { nodeKey: "fraction-of-quantity", nodeTitle: "Fraction of a quantity", state: "needs_review", reason: "Review this skill with a short targeted set." }, mastery: [{ nodeKey: "fraction-of-quantity", nodeTitle: "Fraction of a quantity", state: "needs_review", attemptCount: 2, confirmedCount: 2, score: 1, maxScore: 2 }], reviewDueCount: 1 }} />);
    await user.click(screen.getByRole("button", { name: "开始针对性练习" }));
    await waitFor(() => expect(screen.getByText("Which answer is correct?")).toBeInTheDocument());
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.sessionType).toBe("practice");
    expect(body.knowledgeNodeKey).toBe("fraction-of-quantity");
  });

  it("renders evidence-aware learning analytics and the review queue", () => {
    render(<LearningCenter studentId="student-1" initialHome={{ ...home, analytics: {
      windowDays: 30, from: "2026-07-18T00:00:00Z", to: "2026-08-16T00:00:00Z",
      summary: { completedSessions: 2, answeredQuestions: 4, confirmedAttempts: 3, score: 3, maxScore: 4, activeDays: 2, plannedMinutes: 8, dueReviews: 1, scheduledReviews: 2, startedReviews: 1, completedReviews: 1, completedOnTime: 1 },
      trend: [{ date: "2026-08-16", sessions: 2, answered: 4, confirmed: 3, score: 3, maxScore: 4 }],
      reviews: [{ nodeKey: "fraction-of-quantity", nodeTitle: "Fraction of a quantity", state: "needs_review", status: "due", priority: 95, reason: "A recent result is below the working mastery threshold.", dueAt: "2026-08-16T00:00:00Z", daysOverdue: 1 }],
      history: [{ nodeKey: "ratio-word-problem", nodeTitle: "Ratio word problems", dueAt: "2026-08-15T00:00:00Z", completedAt: "2026-08-16T00:00:00Z", daysOverdue: 1 }],
    } }} />);
    expect(screen.getByText("学习节奏")).toBeInTheDocument();
    expect(screen.getByText("活跃学习日")).toBeInTheDocument();
    expect(screen.getByText("Fraction of a quantity")).toBeInTheDocument();
    expect(screen.getAllByText("已逾期天 1")).toHaveLength(2);
    expect(screen.getByText("复习记录")).toBeInTheDocument();
    expect(screen.getByText("Ratio word problems")).toBeInTheDocument();
  });
});
