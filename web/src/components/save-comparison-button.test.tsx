import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SaveComparisonButton } from "@/components/save-comparison-button";

describe("SaveComparisonButton", () => {
  it("saves the comparison against the current student", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { currentStudentId: "student-1" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: "comparison-1" } }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "idempotency-1" });
    render(<SaveComparisonButton schoolSlugs={["school-one", "school-two"]} />);
    await user.click(screen.getByRole("button", { name: "保存到我的规划" }));
    await waitFor(() => expect(screen.getByText("已保存到我的规划")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/comparisons", expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "学校比较", schoolSlugs: ["school-one", "school-two"], studentId: "student-1" }) }));
  });

  it("offers sign-in when the family session is missing", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    render(<SaveComparisonButton schoolSlugs={["school-one", "school-two"]} />);
    await user.click(screen.getByRole("button", { name: "保存到我的规划" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "登录后保存比较" })).toHaveAttribute("href", "/zh-SG/login"));
  });
});
