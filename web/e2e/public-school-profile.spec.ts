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
    await expect(page.getByRole("link", { name: "收藏", exact: true })).toHaveAttribute("href", /\/login\?next=/);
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

  test("explains Ai Tong P1 demand by registration phase", async ({ page }) => {
    await page.goto("/schools/ai-tong");
    await expect(page.getByRole("heading", { name: "P1 Registration" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "近三年入学难度（按身份）" })).toBeVisible();
    const difficulty = page.getByLabel("近三年 P1 身份难度评估");
    await expect(difficulty.getByText("新加坡公民 SC", { exact: true })).toBeVisible();
    await expect(difficulty.getByText("永久居民 PR", { exact: true })).toBeVisible();
    await expect(difficulty.getByText("外国学生", { exact: true })).toBeVisible();
    await expect(difficulty.getByText("数据不足", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("tab", { name: "综合评估", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Phase 2C", exact: true })).toBeVisible();
    const phaseTab = page.getByRole("tab", { name: "Phase 2C", exact: true });
    await phaseTab.scrollIntoViewIfNeeded();
    await phaseTab.click({ force: true });
    await expect(page.getByRole("heading", { name: "报名阶段综合评估" })).toBeVisible();
    await expect(page.getByText("Phase 2C 年度需求")).toBeVisible();
    await expect(page.getByText("需求偏高").first()).toBeVisible();
  });

  test("evaluates recent secondary cutoff trends from comparable AL records", async ({ page }) => {
    await page.goto("/schools/presbyterian-high");
    const insights = page.getByRole("region", { name: "近三年 AL 综合评估" });
    await expect(insights).toBeVisible();
    await expect(insights.getByText("预估 AL 范围", { exact: true })).toBeVisible();
    await expect(insights.getByText("近年趋紧", { exact: true })).toBeVisible();
    await expect(insights.getByText("2023–2025", { exact: true })).toBeVisible();
  });
});
