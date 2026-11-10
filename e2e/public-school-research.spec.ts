import { expect, test } from "@playwright/test";

test.describe("public school research", () => {
  test("restores map-based school discovery and destination selection", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "The map interaction is covered on the desktop research layout.");
    await page.goto("/schools");
    await expect(page.getByText("按地图查看当前结果")).toBeVisible();
    await expect(page.getByText("点击地图上的学校标记，选择学校后即可规划通勤路线。")).toBeVisible();
    await expect(page.locator(".leaflet-marker-icon").first()).toBeVisible();

    await page.locator(".leaflet-marker-icon").first().click();
    await expect(page.getByRole("button", { name: "选择为目的地" })).toBeVisible();
    await page.getByRole("button", { name: "选择为目的地" }).click();
    await expect(page.getByText("目的地学校")).toBeVisible();
  });

  test("filters the public directory and builds a comparison without signing in", async ({ page }) => {
    await page.goto("/schools");
    await expect(page.getByRole("heading", { name: "找到适合孩子下一站的学校" })).toBeVisible();
    await expect(page.getByText("公开查看学校资料、历年参考和路径信息")).toBeVisible();

    await page.getByRole("link", { name: "小学" }).click();
    await expect(page).toHaveURL(/\/schools\?level=primary/);
    await expect(page.getByRole("heading", { name: "小学学校" })).toBeVisible();

    const compareButtons = page.getByRole("button", { name: "加入比较" });
    await expect(compareButtons.first()).toBeVisible();
    await compareButtons.nth(0).click();
    await compareButtons.nth(1).click();
    await expect(page.getByRole("link", { name: "查看比较" })).toBeVisible();
    const comparisonLink = page.getByRole("link", { name: "查看比较" });
    await expect(comparisonLink).toHaveAttribute("href", /\/compare\?school=/);
    await comparisonLink.click();

    await expect(page.getByRole("heading", { name: "并列结果" })).toBeVisible();
    await expect(page.getByText("公开比较的作用")).toBeVisible();
  });

  test("offers a mobile per-school comparison view", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "The per-school tab is a mobile-only interaction.");
    await page.goto("/schools");
    const compareButtons = page.getByRole("button", { name: "加入比较" });
    await compareButtons.nth(0).click();
    await compareButtons.nth(1).click();
    await page.getByRole("link", { name: "查看比较" }).click();

    const secondSchoolTab = page.getByRole("tab").nth(1);
    await expect(secondSchoolTab).toBeVisible();
    await secondSchoolTab.click();
    await expect(secondSchoolTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("缺失信息保留为空")).toBeVisible();
  });
});
