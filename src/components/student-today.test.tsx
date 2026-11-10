import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StudentToday } from "@/components/student-today";
import type { LearningHome } from "@/lib/learning-contract";
import type { StudentGrowth } from "@/lib/growth-contract";

const learning: LearningHome = {
  sessions: [],
  mastery: [],
  reviewDueCount: 1,
  recommendedPractice: { nodeKey: "fraction", nodeTitle: "Fraction of a quantity", state: "needs_review", reason: "A recent result needs one focused review." },
  availableSubjects: [{ subject: "mathematics", stage: "p6", grade: "primary_6", syllabusVersion: "psle-math-2026" }],
  analytics: {
    windowDays: 30, from: "2026-07-18T00:00:00Z", to: "2026-08-16T00:00:00Z",
    summary: { completedSessions: 2, answeredQuestions: 4, confirmedAttempts: 3, score: 3, maxScore: 4, activeDays: 2, plannedMinutes: 8, dueReviews: 1, scheduledReviews: 2, startedReviews: 1, completedReviews: 1, completedOnTime: 1 },
    trend: [], reviews: [], history: [],
  },
};

const growth = {
  status: "action_required",
  gaps: [],
  bottlenecks: [],
  activeBottleneck: { id: "b-1", goalId: "g-1", gapId: "gap-1", category: "academic_knowledge", state: "active", rank: "primary", impact: "high", urgency: "high", controllability: "high", evidenceWeight: 1, priorityReason: "This knowledge node is below the working threshold.", hypothesis: "Practice is needed.", evidence: [], updatedAt: "2026-08-16T00:00:00Z" },
  tasks: [{ id: "task-1", goalId: "g-1", bottleneckId: "b-1", interventionId: "i-1", position: 1, taskType: "practice", title: "Complete a focused set", description: "Work through the assigned questions.", status: "todo", estimatedMinutes: 15, owner: "student", successCriteria: "Complete", metadata: {}, updatedAt: "2026-08-16T00:00:00Z" }],
} as StudentGrowth;

describe("StudentToday", () => {
  it("connects the single daily task to review evidence and the plan", () => {
    render(<StudentToday studentName="Ari" growth={growth} learning={learning} hasPlan goal={undefined} />);
    expect(screen.getByText("今天只做最重要的一步。")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "复习：Fraction of a quantity" })).toBeInTheDocument();
    expect(screen.getByText("为什么是这一步？")).toBeInTheDocument();
    expect(screen.getAllByText("2").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /进入学习中心/ })).toHaveAttribute("href", "/zh-SG/learn");
    expect(screen.getAllByRole("link", { name: /查看突破计划/ }).length).toBeGreaterThan(0);
  });

  it("offers a first diagnostic when no evidence or task exists", () => {
    render(<StudentToday studentName="Ari" learning={{ ...learning, reviewDueCount: 0, recommendedPractice: undefined, recommendedTask: undefined, analytics: undefined }} hasPlan={false} />);
    expect(screen.getByRole("heading", { name: "完成一次学习诊断" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /进入学习中心/ }).length).toBeGreaterThan(0);
  });
});
