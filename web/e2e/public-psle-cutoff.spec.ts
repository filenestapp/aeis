import { expect, test } from "@playwright/test";

test.describe("public PSLE cutoff topic", () => {
  test("explains PSLE scoring, separates comparable history from posting groups, and shows local data", async ({ page }) => {
    await page.goto("/guides/psle-cutoff");

    await expect(page.getByRole("heading", { name: "PSLE 截分点专题" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "先把 PSLE 分数和学校截分点分开" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "PSLE 截分点应该怎样读？" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "近三年趋势怎么判断？" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "学校 PSLE 截分点数据" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Presbyterian High School" }).first()).toBeVisible();
    await expect(page.getByText("2026 PG1–3")).toBeVisible();
    await expect(page.locator("main a[href^='https://']")).toHaveCount(0);
  });
});
