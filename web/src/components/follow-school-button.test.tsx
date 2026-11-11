import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FollowSchoolButton } from "@/components/follow-school-button";

function renderButton(level = "primary") {
  return render(<FollowSchoolButton slug="ai-tong" level={level} />);
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("FollowSchoolButton", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends signed-out parents to sign in and back to the school", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(401, {})));
    renderButton();
    await waitFor(() => expect(screen.getByRole("link", { name: "关注并提醒" })).toHaveAttribute("href", "/zh-SG/login?next=%2Fschools%2Fai-tong"));
    expect(screen.getByText("P1 报名各阶段开始前 7 天和 1 天，邮件提醒你")).toBeInTheDocument();
  });

  it("follows and unfollows a school", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(200, { data: { schools: [], remindersEnabled: false } }))
      .mockResolvedValueOnce(json(200, { data: { schools: [{ slug: "ai-tong", name: "Ai Tong School", level: "primary", createdAt: "" }], remindersEnabled: true } }))
      .mockResolvedValueOnce(json(200, { data: { schools: [], remindersEnabled: true } }));
    vi.stubGlobal("fetch", fetchMock);
    renderButton();
    fireEvent.click(await screen.findByRole("button", { name: "关注并提醒" }));
    const following = await screen.findByRole("button", { name: /已关注/ });
    expect(fetchMock).toHaveBeenLastCalledWith("/api/school-follows/ai-tong", { method: "PUT" });
    fireEvent.click(following);
    await screen.findByRole("button", { name: "关注并提醒" });
    expect(fetchMock).toHaveBeenLastCalledWith("/api/school-follows/ai-tong", { method: "DELETE" });
  });
});
