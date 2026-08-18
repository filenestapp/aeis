import { expect, test } from "@playwright/test";

test.describe("public pathway explorer", () => {
  test("switches education stages and exposes the next public action", async ({ page }) => {
    await page.goto("/pathways");
    await expect(page.getByRole("heading", { name: "先看清下一站，再决定怎么走" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "从 P6 到中学" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Posting Group.*Full SBB/ })).toBeVisible();

    await page.getByRole("button", { name: /中学.*公开入口/ }).click();
    await expect(page.getByRole("heading", { name: "从中学到下一站" })).toBeVisible();
    await expect(page.getByRole("button", { name: /O-Level.*JC/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "找 JC" })).toHaveAttribute("href", "/schools?level=jc");
  });

  test("fits the public path map inside a 390px viewport", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "The viewport assertion is scoped to the mobile design target.");
    await page.goto("/pathways?stage=international");
    await expect(page.getByRole("heading", { name: "从国际入学开始规划" })).toBeVisible();
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await expect(page.getByRole("link", { name: "了解 AEIS" })).toBeVisible();
  });
});
