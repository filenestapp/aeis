import { expect, test } from "@playwright/test";

test.describe("public discovery homepage", () => {
  test("keeps the page within the viewport", async ({ page }) => {
    await page.goto("/");

    const dimensions = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  });

  test("guides desktop visitors into a saved planning profile", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "The mobile header uses the navigation menu.");
    await page.goto("/");

    const planningLink = page.getByRole("link", { name: "登录 / 开始规划" });
    await expect(planningLink).toBeVisible();
    await expect(planningLink).toHaveAttribute("href", "/zh-SG/login?next=%2Fplan");
  });

  test("answers a public question, switches stage, and builds an anonymous comparison", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: /从今天.*到孩子的下一站/ })).toBeVisible();
    await expect(page.getByText("公开查看学校，不需要登录")).toBeVisible();
    await expect(page.getByRole("region", { name: "问题公开答案" })).toHaveCount(0);

    const question = page.getByLabel("想了解什么");
    await question.fill("孩子想走 DSA，需要准备什么？");
    await page.getByRole("button", { name: "查看答案" }).click();
    await expect(page.getByRole("region", { name: "问题公开答案" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "先确定当前节点，再看下一站需要什么条件" })).toBeVisible();
    await expect(page.getByText("针对问题：孩子想走 DSA，需要准备什么？")).toBeVisible();

    await page.getByRole("button", { name: /想比较 2–3 所学校/ }).click();
    await expect(page.getByRole("heading", { name: "先用同一口径比较，再决定是否建立规划" })).toBeVisible();

    await page.getByRole("button", { name: "中学阶段 Sec 1 – Sec 4" }).click();
    await expect(page.getByRole("heading", { name: /中学阶段（Sec 1 – Sec 4）学校预览/ })).toBeVisible();
    const compareButton = page.getByRole("button", { name: "加入比较" }).first();
    await expect(compareButton).toBeVisible();
    await compareButton.click();
    await expect(page.getByRole("button", { name: "已加入" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /比较已选 1 所学校/ })).toHaveAttribute("href", /\/compare\?school=/);
  });
});
