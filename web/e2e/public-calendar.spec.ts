import { expect, test } from "@playwright/test";

test.describe("public academic calendar", () => {
  test("shows public dates, stage/category filters, and the month view", async ({ page }) => {
    await page.goto("/calendar?year=2026");

    await expect(page.getByRole("heading", { name: "重要日期，不再靠家长自己拼" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "把重要日期放进真实生活" })).toBeVisible();
    await expect(page.getByText("43 个 2026 年节点")).toBeVisible();
    await expect(page.getByRole("link", { name: "找学校" }).first()).toHaveAttribute("href", "/schools");

    const stageFilter = page.getByLabel("阶段");
    const categoryFilter = page.getByLabel("类别");
    await expect(stageFilter).toHaveValue("all");
    await expect(categoryFilter.locator("option")).toHaveCount(7);

    await stageFilter.selectOption("primary");
    await expect(page.getByRole("button", { name: /小一报名：Phase 2C Supplementary/ }).first()).toBeVisible();
    await expect(page.getByText("43 个可查看节点")).not.toBeVisible();

    await categoryFilter.selectOption("Admissions");
    await expect(page.getByRole("button", { name: /小一报名：Phase 2C Supplementary/ }).first()).toBeVisible();
    await expect(page.getByText("学校费用扣款安排")).not.toBeVisible();

    await page.getByRole("tab", { name: "月历" }).click();
    await expect(page.getByRole("heading", { name: /8月/ })).toBeVisible();
    const todayHeading = await page.evaluate(() => new Intl.DateTimeFormat("zh-SG", {
      timeZone: "Asia/Singapore",
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(new Date()));
    await expect(page.getByRole("heading", { name: todayHeading })).toBeVisible();
  });

  test("keeps the public calendar within a 390px viewport and offers a login continuation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "The viewport assertion is scoped to the mobile design target.");
    await page.goto("/calendar?year=2026");

    await expect(page.getByRole("heading", { name: "重要日期，不再靠家长自己拼" })).toBeVisible();
    await expect(page.getByRole("link", { name: /登录设置提醒/ })).toHaveAttribute("href", /\/login\?next=/);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
  });
});
