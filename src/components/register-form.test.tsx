import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RegisterForm } from "./register-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

describe("RegisterForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests an email code and completes registration with a password", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { status: "accepted", devCode: "123456" } }), { status: 202, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { user: { id: "user-1" }, expiresAt: "2026-09-01T00:00:00Z" } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText("邮箱地址"), { target: { value: "parent@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    await waitFor(() => expect(screen.getByLabelText("邮箱验证码")).toBeVisible());
    expect(screen.getByText("开发环境验证码：123456")).toBeVisible();

    fireEvent.change(screen.getByLabelText("邮箱验证码"), { target: { value: "123456" } });
    fireEvent.change(screen.getByLabelText("设置密码"), { target: { value: "password-123" } });
    fireEvent.change(screen.getByLabelText("确认密码"), { target: { value: "password-123" } });
    fireEvent.click(screen.getByRole("button", { name: "完成注册并开始规划" }));

    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/auth/register/verify", expect.objectContaining({ method: "POST", body: JSON.stringify({ email: "parent@example.com", code: "123456", password: "password-123" }) })));
  });
});
