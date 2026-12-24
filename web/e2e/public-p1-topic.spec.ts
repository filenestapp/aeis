import { expect, test } from "@playwright/test";

test.describe("public P1 topic", () => {
  test("organizes phases, balloting, PV, practices, and local school data", async ({ page }) => {
    await page.goto("/guides/p1-registration");

    await expect(page.getByRole("heading", { name: "新加坡 P1 入学专题" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "每个阶段什么时候报名？" })).toBeVisible();
    await expect(page.getByText("Phase 2C Supplementary", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "每个 Phase 是什么？" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "How balloting works" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Parent Volunteer scheme" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "提高选中心仪学校机会的实践" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "近三年学校 P1 数据" })).toBeVisible();
    await expect(page.getByRole("link", { name: "查看本站 PV 学校清单 →" })).toHaveAttribute("href", "/guides/p1-registration/pv");
    await expect(page.getByRole("heading", { name: "2027 年报名起，Phase 2C 规则有变" })).toBeVisible();
    // The 2027 rules cite MOE; no other site is linked or named.
    await expect(page.locator("#rules-2027 a[href^='https://www.moe.gov.sg/']")).toHaveCount(4);
    await expect(page.locator("main a[href^='https://']:not([href^='https://www.moe.gov.sg/'])")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/SG ?Schooling|source-backed|sourceState|源站|来源/i);
    await expect(page.getByRole("link", { name: "Ai Tong School" }).last()).toBeVisible();
  });

  test("shows the locally collected PV school list", async ({ page }) => {
    await page.goto("/guides/p1-registration/pv");

    await expect(page.getByRole("heading", { name: "Parent Volunteer 学校清单" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ai Tong School" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "80 小时起" }).first()).toBeVisible();
    await expect(page.locator("main a[href^='https://']")).toHaveCount(0);
  });
});
