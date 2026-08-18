import { expect, test } from "@playwright/test";

test.describe("public learning center", () => {
  test("explains the learning loop before login and preserves the next step", async ({ page }) => {
    await page.goto("/learn");

    await expect(page.getByRole("heading", { name: "让每次练习，都回到下一步" })).toBeVisible();
    await expect(page.getByText("公开了解 · 登录后开始")).toBeVisible();
    await expect(page.getByRole("heading", { name: "从薄弱点到可执行的学习动作" })).toBeVisible();
    await expect(page.getByRole("link", { name: /开始我的学习诊断/ })).toHaveAttribute("href", "/login?next=%2Flearn");
    await expect(page.getByRole("heading", { name: "公开能看懂，私有才会记录" })).toBeVisible();
    await expect(page.getByText("没有登录可以使用学习中心吗？")).toBeVisible();
  });

  test("fits the public learning page inside a 390px viewport", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "The viewport assertion is scoped to the mobile design target.");
    await page.goto("/learn");

    await expect(page.getByRole("heading", { name: "让每次练习，都回到下一步" })).toBeVisible();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await expect(page.getByRole("link", { name: /建立学生档案/ })).toBeVisible();
  });
});
