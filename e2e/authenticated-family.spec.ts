import { expect, test } from "@playwright/test";

test.describe("authenticated family journey", () => {
  test("signs in, creates a student profile, saves notification preferences, and reads notifications", async ({ page }, testInfo) => {
    const email = `e2e-${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}@example.test`;
    let familyID = "";

    try {
      await test.step("sign in with the development challenge link", async () => {
        await page.goto("/login");
        await page.getByRole("tab", { name: "邮箱验证码登录" }).click();
        await page.getByLabel("邮箱地址").fill(email);
        await page.getByRole("button", { name: "发送登录链接" }).click();
        await expect(page.getByRole("link", { name: "开发环境：打开登录链接" })).toBeVisible();
        await page.getByRole("link", { name: "开发环境：打开登录链接" }).click();
        await expect(page).toHaveURL(/\/auth\/verify\?token=/);
        await expect(page.getByRole("heading", { name: "登录成功" })).toBeVisible();
        await page.getByRole("link", { name: "进入升学规划" }).click();
        await expect(page).toHaveURL(/\/plan$/);
        const familyResponse = await page.request.get("/api/families/current");
        expect(familyResponse.ok()).toBeTruthy();
        const familyPayload = await familyResponse.json() as { data?: { id?: string } };
        familyID = familyPayload.data?.id ?? "";
        expect(familyID).toMatch(/^[0-9a-f-]{36}$/);
      });

      await test.step("complete the five-step student profile", async () => {
        await page.goto("/onboarding/students/new");
        await page.getByLabel("学生称呼").fill("E2E Student");
        await page.getByLabel(/我确认自己是家庭管理员/).check();
        await page.getByRole("button", { name: /继续：学习阶段/ }).click();

        await page.locator('label:has(input[name="stage"][value="p6"])').click();
        await page.getByRole("button", { name: /继续：当前情况/ }).click();

        await page.getByLabel("身份").selectOption("singapore_citizen");
        await page.getByLabel("学生性别").selectOption("male");
        await page.getByRole("combobox", { name: "目前学校" }).fill("teck");
        await page.getByRole("option", { name: /Teck Whye Primary School/ }).click();
        await page.getByRole("button", { name: /继续：目标偏好/ }).click();

        await page.locator('label:has(input[name="priority"][value="balanced"])').click();
        await page.getByRole("button", { name: /继续：确认档案/ }).click();

        await page.getByRole("button", { name: "确认并完成建档" }).click();
        await expect(page.getByRole("heading", { name: "学生档案已建立" })).toBeVisible();
        await page.getByRole("link", { name: "进入我的规划" }).click();
        await expect(page).toHaveURL(/\/plan$/);
        await expect(page.getByRole("heading", { name: "我的升学规划" })).toBeVisible();
        await expect(page).toHaveScreenshot("plan-empty.png", {
          fullPage: true,
          animations: "disabled",
          caret: "hide",
          scale: "css",
          mask: [page.locator('[class*="userSummary"]'), page.getByText("E2E Student", { exact: true })],
        });

        await page.goto("/learn");
        await expect(page.getByRole("heading", { name: "学习中心" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "学习入口" })).toBeVisible();
        await expect(page.getByRole("link", { name: "查看我的规划" })).toBeVisible();
      });

      await test.step("enable an in-app notification preference", async () => {
        await page.goto("/account/family");
        await expect(page.getByRole("heading", { name: "家庭协作" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "学生档案" })).toBeVisible();
        await expect(page.getByRole("link", { name: "添加学生档案" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "我的提醒偏好" })).toBeVisible();
        const newsRow = page.locator('[class*="notificationRow"]').filter({ hasText: "教育资讯摘要" });
        await expect(newsRow).toBeVisible();
        await newsRow.getByRole("button", { name: "未开启" }).nth(1).click();
        await expect(newsRow.getByRole("button", { name: "已开启" })).toHaveCount(1);
        await expect(page).toHaveScreenshot("family-account.png", {
          fullPage: true,
          animations: "disabled",
          caret: "hide",
          scale: "css",
          mask: [page.locator('[class*="userSummary"]'), page.locator('[class*="memberMain"] strong'), page.getByText("E2E Student", { exact: true })],
        });
      });

      await test.step("read the private family and notification APIs", async () => {
        const preferencesResponse = await page.request.get(`/api/families/${familyID}/notification-preferences`);
        expect(preferencesResponse.ok()).toBeTruthy();
        const preferencesPayload = await preferencesResponse.json() as { data?: Array<{ eventType: string; channel: string; enabled: boolean }> };
        expect(preferencesPayload.data).toEqual(expect.arrayContaining([
          expect.objectContaining({ eventType: "news_digest", channel: "in_app", enabled: true }),
        ]));

        const notificationsResponse = await page.request.get(`/api/families/${familyID}/notifications`);
        expect(notificationsResponse.ok()).toBeTruthy();
        const notificationsPayload = await notificationsResponse.json() as { data?: unknown[] };
        expect(Array.isArray(notificationsPayload.data)).toBeTruthy();
      });
    } finally {
      if (familyID) {
        await page.request.post(`/api/families/${familyID}/data-jobs`, {
          headers: { "Content-Type": "application/json", "Idempotency-Key": `e2e-cleanup-${email}` },
          data: { type: "delete_family", confirmation: "DELETE FAMILY" },
        });
      }
    }
  });
});
