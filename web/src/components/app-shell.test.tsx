import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app-shell";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/plan",
  useRouter: () => ({ replace, refresh }),
}));

const context = {
  user: {
    id: "user-1",
    email: "parent@example.test",
    locale: "zh-SG",
    timezone: "Asia/Singapore",
  },
  family: {
    id: "family-1",
    displayName: "My Family",
    isDefaultName: true,
    locale: "zh-SG",
    timezone: "Asia/Singapore",
    role: "family_owner" as const,
    memberCount: 1,
  },
};

describe("AppShell", () => {
  beforeEach(() => {
    replace.mockReset();
    refresh.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
  });

  it("shows the authenticated family context and active plan navigation", () => {
    render(<AppShell context={context}><div>Private content</div></AppShell>);
    expect(screen.getByText("Private content")).toBeInTheDocument();
    expect(screen.getAllByText("我的家庭").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /我的规划/ })[0]).toHaveAttribute("aria-current", "page");
  });

  it("revokes the session through the BFF before returning to sign in", async () => {
    const user = userEvent.setup();
    render(<AppShell context={context}><div>Private content</div></AppShell>);
    await user.click(screen.getByLabelText("打开用户菜单"));
    await user.click(screen.getByRole("button", { name: "退出登录" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/auth/logout", { method: "POST" }));
    expect(replace).toHaveBeenCalledWith("/login");
    expect(refresh).toHaveBeenCalled();
  });

  it("exposes an add-profile action while keeping the active student switcher scoped", async () => {
    const user = userEvent.setup();
    render(<AppShell context={context} students={[
      { id: "student-1", displayName: "Child One", currentStage: "p6", onboardingStatus: "completed" },
      { id: "student-2", displayName: "Child Two", currentStage: "p5", onboardingStatus: "in_progress" },
    ]} currentStudentId="student-1"><div>Private content</div></AppShell>);
    await user.click(screen.getByLabelText("切换当前学生"));
    expect(screen.getByRole("button", { name: /Child Two/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "添加学生档案" })).toHaveAttribute("href", "/zh-SG/onboarding/students/new");
  });
});
