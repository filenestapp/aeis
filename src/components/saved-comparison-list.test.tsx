import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SavedComparisonList } from "@/components/saved-comparison-list";

describe("SavedComparisonList", () => {
  it("opens a saved comparison and removes it from the family list", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "comparison-1", title: "中学候选", schoolSlugs: ["school-one", "school-two"], createdAt: "2026-01-01", updatedAt: "2026-01-01" }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { deleted: true } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SavedComparisonList />);
    await waitFor(() => expect(screen.getByText("中学候选")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: /打开比较/ })).toHaveAttribute("href", "/zh-SG/compare?school=school-one&school=school-two");
    await user.click(screen.getByRole("button", { name: "删除 中学候选" }));
    await waitFor(() => expect(screen.getByText("还没有保存过学校比较。")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/comparisons/comparison-1", { method: "DELETE" });
  });
});
