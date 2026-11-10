import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FamilyCollaboration } from "@/components/family-collaboration";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const family = { id: "family-1", displayName: "My Family", isDefaultName: true, role: "family_owner" as const, memberCount: 1 };
const students = [{ id: "student-1", displayName: "Ari" }, { id: "student-2", displayName: "Bea" }];

describe("FamilyCollaboration", () => {
  it("creates a scoped guardian invitation and exposes the returned accept path", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [family] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "member-1", userId: "user-1", email: "owner@example.test", role: "family_owner", status: "active", studentIds: [] }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: "invite-1", acceptPath: "/invite/accept?token=test-token" } }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [family] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "invite-1", email: "guardian@example.test", role: "guardian", studentIds: ["student-1"], status: "pending", expiresAt: "2026-08-24T00:00:00Z" }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "family-key-1" });
    render(<FamilyCollaboration initialFamily={family} initialStudents={students} />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "邀请家庭成员" })).toBeInTheDocument());
    await user.type(screen.getByLabelText("邮箱地址"), "guardian@example.test");
    await user.click(screen.getByLabelText("Ari"));
    await user.click(screen.getByRole("button", { name: "创建邀请链接" }));
    await waitFor(() => expect(screen.getByText("/invite/accept?token=test-token")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/families/family-1/invitations", expect.objectContaining({ method: "POST" }));
  });

  it("keeps the invite form hidden for a guardian", async () => {
    const guardianFamily = { ...family, role: "guardian" as const };
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [guardianFamily] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "member-1", userId: "user-1", email: "guardian@example.test", role: "guardian", status: "active", studentIds: ["student-1"] }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 })));
    render(<FamilyCollaboration initialFamily={guardianFamily} initialStudents={students} />);
    await waitFor(() => expect(screen.getByText("只有家庭家长可以创建或撤销邀请。")).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "邀请家庭成员" })).not.toBeInTheDocument();
  });

  it("updates a family notification preference without changing another channel", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [family] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "member-1", userId: "user-1", email: "owner@example.test", role: "family_owner", status: "active", studentIds: [] }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: "pref-1", eventType: "plan_deadline", channel: "email", enabled: true, quietHours: {} } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<FamilyCollaboration initialFamily={family} initialStudents={students} />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "我的提醒偏好" })).toBeInTheDocument());
    await user.click(screen.getAllByRole("button", { name: "未开启" })[0]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/families/family-1/notification-preferences", expect.objectContaining({ method: "PUT" })));
    expect(fetchMock.mock.calls.at(-1)?.[1]).toEqual(expect.objectContaining({ body: expect.stringContaining('"eventType":"plan_deadline"') }));
  });
});
