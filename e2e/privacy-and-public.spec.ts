import { expect, test } from "@playwright/test";

test.describe("public/private boundary", () => {
  test("public school discovery remains crawlable while private navigation is protected", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/狮城升学指南/);
    await expect(page.locator("header")).toBeVisible();

    const robots = await page.locator('meta[name="robots"]').getAttribute("content");
    expect(robots).not.toContain("noindex");

    await page.goto("/plan");
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("private family page does not render to an unauthenticated browser", async ({ page }) => {
    await page.goto("/account/family");
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(page.getByRole("heading", { name: "陪孩子走好每一步升学路" })).toBeVisible();
  });

  test("invitation acceptance page is private and handles an invalid token without leaking data", async ({ page }) => {
    await page.goto("/invite/accept?token=invalid-token");
    await expect(page).toHaveTitle(/接受家庭邀请/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { name: "登录后接受邀请" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("studentId");
  });

  test("private BFF rejects unauthenticated family data requests", async ({ request }) => {
    const response = await request.get("/api/families/00000000-0000-0000-0000-000000000000/data-jobs");
    expect(response.status()).toBe(401);
    const payload = await response.json();
    expect(payload.error.code).toBe("AUTH_SESSION_INVALID");

    const notificationResponse = await request.get("/api/families/00000000-0000-0000-0000-000000000000/notification-preferences");
    expect(notificationResponse.status()).toBe(401);
    const notificationPayload = await notificationResponse.json();
    expect(notificationPayload.error.code).toBe("AUTH_SESSION_INVALID");

    const deliveriesResponse = await request.get("/api/families/00000000-0000-0000-0000-000000000000/notifications");
    expect(deliveriesResponse.status()).toBe(401);
    const deliveriesPayload = await deliveriesResponse.json();
    expect(deliveriesPayload.error.code).toBe("AUTH_SESSION_INVALID");
  });
});
