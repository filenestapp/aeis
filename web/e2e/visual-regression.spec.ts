import { expect, test } from "@playwright/test";

test.describe("public visual regression", () => {
  for (const route of [
    { slug: "login", path: "/login" },
    { slug: "p1-guide", path: "/guides/p1-registration" },
    { slug: "methodology", path: "/methodology" },
  ]) {
    test(`${route.slug} matches the approved responsive baseline`, async ({ page }) => {
      await page.goto(route.path, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${route.slug}.png`, {
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        scale: "css",
      });
    });
  }
});
