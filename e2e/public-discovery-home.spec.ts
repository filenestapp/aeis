import { expect, test } from "@playwright/test";

test.describe("public discovery homepage", () => {
  test("answers a public question, switches stage, and builds an anonymous comparison", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: /从今天.*到孩子的下一站/ })).toBeVisible();
    await expect(page.getByText("公开查看学校，不需要登录")).toBeVisible();

    await page.getByRole("button", { name: /想比较 2–3 所学校/ }).click();
    await expect(page.getByRole("heading", { name: "先用同一口径比较，再决定是否建立规划" })).toBeVisible();

    await page.getByRole("button", { name: "中学阶段 Sec 1 – Sec 4" }).click();
    await expect(page.getByRole("heading", { name: "公开资料，先看适合的选择" })).toBeVisible();
    await expect(page.getByText("中学阶段 · 学校预览")).toBeVisible();

    const compareButton = page.getByRole("button", { name: "加入比较" }).first();
    await expect(compareButton).toBeVisible();
    await compareButton.click();
    await expect(page.getByRole("button", { name: "已加入" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /比较已选 1 所学校/ })).toHaveAttribute("href", /\/compare\?school=/);
  });
});
