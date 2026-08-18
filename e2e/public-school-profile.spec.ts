import { expect, test } from "@playwright/test";

test.describe("public school profile", () => {
  test("opens a complete public profile and preserves the next-step actions", async ({ page }) => {
    await page.goto("/schools");
    const detailLink = page.getByRole("link", { name: "查看完整资料" }).first();
    await expect(detailLink).toBeVisible();
    await detailLink.click();

    await expect(page).toHaveURL(/\/schools\/[^/]+$/);
    await expect(page.getByText("PUBLIC SCHOOL PROFILE")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "学校概览" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "历年数据与筛选" })).toBeVisible();

    await expect(page.getByRole("link", { name: "加入比较" })).toHaveAttribute("href", /\/compare\?school=/);
    await expect(page.getByRole("link", { name: "收藏" })).toHaveAttribute("href", /\/login\?next=/);
    await expect(page.getByRole("link", { name: "加入规划" })).toHaveAttribute("href", /\/login\?next=.*plan.*school/);
  });

  test("keeps the public profile inside a 390px viewport", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "The viewport assertion is scoped to the mobile design target.");
    await page.goto("/schools");
    await page.getByRole("link", { name: "查看完整资料" }).first().click();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await expect(page.getByRole("link", { name: "加入比较" })).toBeVisible();
    await expect(page.getByRole("link", { name: "获取个性化评估" })).toBeVisible();
  });
});
