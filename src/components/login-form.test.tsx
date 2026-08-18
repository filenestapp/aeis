import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./login-form";

describe("LoginForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("submits an email challenge and shows the development verification link", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: {
        status: "accepted",
        expiresAt: "2026-08-16T10:15:00Z",
        devVerifyUrl: "/auth/verify?token=one-time-token",
      },
    }), { status: 202, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("邮箱地址"), { target: { value: "parent@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "发送登录链接" }));

    await waitFor(() => expect(screen.getByRole("link", { name: /开发环境/ })).toHaveAttribute("href", "/auth/verify?token=one-time-token"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/challenges", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ email: "parent@example.com" }),
    }));
  });

  it("maps the stable rate-limit error to localized feedback", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: "AUTH_RATE_LIMITED", message: "Too many sign-in requests" },
    }), { status: 429, headers: { "Content-Type": "application/json" } })));

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("邮箱地址"), { target: { value: "parent@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "发送登录链接" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("登录请求过于频繁"));
  });
});
