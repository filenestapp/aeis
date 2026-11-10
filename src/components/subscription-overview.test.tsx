import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SubscriptionOverview } from "@/components/subscription-overview";
import type { CurrentContext } from "@/lib/auth-session";

const context = {
  user: { id: "user-1", email: "parent@example.com", locale: "zh-SG", timezone: "Asia/Singapore" },
  family: { id: "family-1", displayName: "林家", isDefaultName: false, role: "family_owner", memberCount: 2 },
} as CurrentContext;

describe("SubscriptionOverview", () => {
  it("makes the free boundary and future family value explicit", () => {
    render(<SubscriptionOverview context={context} />);

    expect(screen.getByRole("heading", { name: "订阅与权益" })).toBeInTheDocument();
    expect(screen.getByText("永久免费")).toBeInTheDocument();
    expect(screen.getAllByText("预览中", { exact: true })).toHaveLength(2);
    expect(screen.queryByText("订阅由家庭负责人管理；你的学生与学习权限会随家庭授权同步")).not.toBeInTheDocument();
    expect(screen.getByText("林家 · 家庭负责人可管理未来订阅")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /返回我的规划/ })).toHaveAttribute("href", "/zh-SG/plan");
  });
});
