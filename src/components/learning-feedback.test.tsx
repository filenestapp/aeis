import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LearningFeedbackView } from "@/components/learning-feedback";
import type { LearningFeedback } from "@/lib/learning-contract";

const feedback: LearningFeedback = {
  sessionId: "session-1", studentId: "student-1", status: "graded", subject: "mathematics", purpose: "补充当前数学能力证据",
  items: [{ attemptId: "attempt-1", position: 1, questionStem: "Explain the method.", nodeTitle: "多步推理", response: { value: "我先找出关系" }, score: 1, maxScore: 2, method: "rubric", status: "succeeded", confidence: 0.95, masteryEligible: true, reviewRequired: false, feedback: "第二步还需要写清楚。", criteria: [{ id: "method", criterion: "说明方法", score: 1, maxScore: 1, status: "met", evidence: "写出了第一步关系" }, { id: "check", criterion: "完成检查", score: 0, maxScore: 1, status: "not_met", evidence: "没有说明如何检查" }], reviewId: "review-1", reviewStatus: "approved" }],
};

describe("LearningFeedbackView", () => {
  it("shows evidence, records a correction locally, and submits an appeal", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { status: "submitted" } }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LearningFeedbackView initialFeedback={feedback} />);

    expect(screen.getByRole("heading", { name: "部分步骤正确，继续完善作答" })).toBeInTheDocument();
    expect(screen.getByText("2. 完成检查")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "修改答案" }), "我会先做估算检查");
    await user.click(screen.getByRole("button", { name: "完成修改" }));
    expect(screen.getByRole("status")).toHaveTextContent("修改已保存在本次反馈中");
    await user.click(screen.getAllByRole("button", { name: "申请复核" })[0]);
    await user.type(screen.getByRole("textbox", { name: "申诉理由" }), "评分没有识别第二步证据");
    await user.click(screen.getByRole("button", { name: "提交复核申请" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/grading/reviews/review-1/appeal", expect.objectContaining({ method: "POST" })));
    expect(screen.getByText("复核申请已提交，原评分会保留，结果将在复核完成后更新。")).toBeInTheDocument();
  });
});


it("does not treat evidence eligibility or a stale met label as a correct answer", () => {
 render(<LearningFeedbackView initialFeedback={{...feedback,items:[{...feedback.items[0],score:0,maxScore:1,criteria:[{id:"correctness",criterion:"Complete the question",score:0,maxScore:1,status:"met",evidence:"Scoring result"}]}]}} />);
 expect(screen.getByRole("heading",{name:"这次作答需要再看一步"})).toBeInTheDocument();
 expect(screen.queryByText("已达成",{exact:true})).not.toBeInTheDocument();
});
