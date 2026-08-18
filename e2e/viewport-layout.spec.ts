import { expect, test } from "@playwright/test";

test.describe("responsive public layout", () => {
  test("keeps discovery and sign-in pages inside the viewport", async ({ page }) => {
    for (const path of ["/", "/schools", "/login"]) {
      await page.goto(path);
      await expect(page.locator("header").first()).toBeVisible();

      const dimensions = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(dimensions.scrollWidth, `${path} overflows horizontally`).toBeLessThanOrEqual(dimensions.clientWidth + 1);
    }
  });
});
