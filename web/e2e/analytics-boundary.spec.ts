import { expect, test, type Page } from "@playwright/test";

/**
 * Needs a server started with GA_MEASUREMENT_ID and CLARITY_PROJECT_ID set to
 * dummy values. Every Google and Clarity request is answered here, so nothing
 * leaves the machine. The Clarity stub records each address its document shows.
 */
const stub = `
  const seen = JSON.parse(sessionStorage.getItem("recorded") || "[]");
  const note = () => { if (seen.at(-1) !== location.href) { seen.push(location.href); sessionStorage.setItem("recorded", JSON.stringify(seen)); } };
  note(); new MutationObserver(note).observe(document, { subtree: true, childList: true, attributes: true });
  addEventListener("popstate", note);
  for (const name of ["pushState", "replaceState"]) { const original = history[name]; history[name] = function (...args) { original.apply(this, args); note(); }; }
`;
const recorded = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("recorded") || "[]") as string[]);
const trackerPresent = (page: Page) => page.evaluate(() => "clarity" in window || "gtag" in window);

test.beforeEach(async ({ page }) => {
  await page.route(/clarity\.ms|googletagmanager\.com|google-analytics\.com/, (route) => route.request().url().includes("clarity.ms/tag")
    ? route.fulfill({ contentType: "application/javascript", body: stub })
    : route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.goto("/zh-SG");
  const consent = page.getByRole("region", { name: "访问统计设置" });
  test.skip(!(await consent.waitFor({ timeout: 5000 }).then(() => true, () => false)), "server has no analytics IDs");
  await consent.getByRole("button", { name: "同意", exact: true }).click();
  await expect.poll(() => recorded(page)).toHaveLength(1);
});

test("a recorder never sees the login page, including on back and forward", async ({ page }) => {
  await page.locator(".header-cta").click();
  await expect(page).toHaveURL(/\/zh-SG\/login/);
  await expect(page.locator("h1").first()).toBeVisible();
  expect(await trackerPresent(page)).toBe(false);

  await page.goBack();
  await expect(page).toHaveURL(/\/zh-SG$/);
  await expect.poll(() => trackerPresent(page)).toBe(true);
  await page.goForward();
  await expect(page).toHaveURL(/\/zh-SG\/login/);
  await expect.poll(() => trackerPresent(page)).toBe(false);
  expect((await recorded(page)).filter((url) => url.includes("login"))).toEqual([]);
});

for (const path of ["/zh-SG/register", "/zh-SG/invite/accept?token=secret", "/zh-SG/auth/verify?token=secret", "/zh-SG/learn", "/zh-SG/plan"]) {
  test(`nothing loads on ${path}`, async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => { if (/clarity\.ms|googletagmanager|google-analytics/.test(request.url())) requests.push(request.url()); });
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    // Consent is read after hydration; leave time for a loader to appear.
    await page.waitForTimeout(1500);
    expect(await trackerPresent(page)).toBe(false);
    expect(requests).toEqual([]);
    expect((await recorded(page)).filter((url) => url.includes("token="))).toEqual([]);
  });
}
