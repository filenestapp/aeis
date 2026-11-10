import { getPlanningWizardContent } from "../src/lib/planning-wizard-content";
import { getTaskExecutionContent } from "../src/lib/task-execution-content";
import { expect, test } from "@playwright/test";
import { planningContent as content } from "../src/lib/planning-content.zh-SG";
import { getPlanningStrategyContent } from "../src/lib/planning-strategy-content";

const strategyContent = getPlanningStrategyContent("zh-SG");
const wizard = getPlanningWizardContent("zh-SG");

test("creates a preparation plan, recovers from a failed request, previews and saves school references", async ({ page, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  const origin = new URL(baseURL!).origin;
  const headers = { Origin: origin, "Content-Type": "application/json" };
  const email = `planning-e2e-${testInfo.project.name}-${Date.now()}@example.test`;
  const challengeResponse = await page.request.post("/api/auth/challenges", { headers, data: { email } });
  expect(challengeResponse.ok()).toBeTruthy();
  const challenge = await challengeResponse.json();
  expect(challenge.data.devVerifyUrl, "This test requires the existing development challenge provider").toBeTruthy();
  const token = new URL(challenge.data.devVerifyUrl, origin).searchParams.get("token");
  const verified = await page.request.post("/api/auth/verify", { headers, data: { token } });
  expect(verified.ok()).toBeTruthy();
  const studentResponse = await page.request.post("/api/students", {
    headers: { ...headers, "Idempotency-Key": `student-${Date.now()}` },
    data: { displayName: "Planning Journey Test", consent: { accepted: true, policyVersion: "2026-08-16" } },
  });
  expect(studentResponse.status()).toBe(201);
  const student = (await studentResponse.json()).data;
  const patched = await page.request.patch(`/api/students/${student.id}/profile`, {
    headers: { ...headers, "Idempotency-Key": `profile-${Date.now()}` },
    data: { expectedVersion: 1, onboardingStep: 5, completeOnboarding: true, fields: [
      { key: "stage", status: "known", value: "p5" },
      { key: "citizenship", status: "known", value: "permanent_resident" },
      { key: "student_gender", status: "known", value: "male" },
      { key: "estimated_psle_score", status: "unknown" },
      { key: "postal_code", status: "unknown" },
      { key: "current_school", status: "unknown" },
      { key: "target_school", status: "unknown" },
      { key: "planning_priority", status: "known", value: "balanced" },
    ] },
  });
  expect(patched.status(), await patched.text()).toBe(200);
  const patches: {fields: unknown[]}[]=[];
  page.on("request",request=>{if(request.method()==="PATCH" && request.url().endsWith("/profile")) patches.push(request.postDataJSON());});
  await page.goto("/zh-SG/plan");
  const planning = page.getByRole("region", { name: content.eyebrow });
  await expect(planning.getByRole("heading",{name:wizard.titles[0]})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("01-profile.png"),fullPage:true});
  if(testInfo.project.name==="mobile-390") {
    const next=await planning.getByRole("button",{name:wizard.next,exact:true}).boundingBox();
    expect(next).toBeTruthy();
    expect(next!.y+next!.height).toBeLessThanOrEqual(page.viewportSize()!.height-64);
    await page.screenshot({path:testInfo.outputPath("01-profile-viewport.png")});
  }
  await planning.getByRole("button",{name:wizard.next,exact:true}).click();
  await expect(planning.getByRole("heading",{name:wizard.titles[1]})).toBeVisible();
  await planning.getByRole("button",{name:wizard.next,exact:true}).click();
  await expect(planning.getByLabel(content.score)).toHaveValue("");
  const requestKeys: string[] = [];
  let simulateFailure = true;
  await page.route(`**/api/students/${student.id}/plans`, async (route) => {
    if (route.request().method() === "POST") {
      requestKeys.push(route.request().headers()["idempotency-key"]);
      if (simulateFailure) {
        simulateFailure = false;
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "PLANNING_SERVICE_UNAVAILABLE" } }) });
        return;
      }
    }
    await route.continue();
  });
  await planning.getByRole("button", { name: content.generatePlan }).click();
  await expect(planning.getByRole("alert")).toContainText(content.serviceError);
  await expect(planning.getByRole("heading",{name:wizard.titles[2]})).toBeVisible();
  await planning.getByRole("button", { name: content.retry, exact: true }).click();
  await expect(planning.getByText(content.preparationTitle,{exact:true})).toBeVisible();
  expect(requestKeys).toHaveLength(2);
  expect(requestKeys[0]).toBe(requestKeys[1]);
  const readPlan = async () => (await (await page.request.get(`/api/students/${student.id}/plans`)).json()).data.plan;
  let plan = await readPlan();
  expect(plan.currentVersion).toBe(1);
  expect(plan.current.snapshot.profile.scoreHigh).toBe(0);
  expect(plan.current.snapshot.recommendations).toEqual([]);

  await planning.getByRole("button",{name:wizard.adjust,exact:true}).click();
  await planning.getByRole("combobox",{name:strategyContent.citizenship,exact:true}).selectOption("permanent_resident");
  await planning.getByRole("button",{name:wizard.next,exact:true}).click();
  await planning.getByLabel(content.targetSchool).fill("Hwa Chong");
  await page.screenshot({path:testInfo.outputPath("02-goal.png"),fullPage:true});
  await planning.getByRole("button",{name:wizard.next,exact:true}).click();
  await planning.getByLabel(content.score).fill("7");
  for (const [subject,label] of Object.entries(strategyContent.subjects)) {
    await planning.getByRole("combobox",{name:`${label} AL`,exact:true}).selectOption(subject==="mother_tongue"?"1":"2");
  }
  await planning.getByLabel(strategyContent.weeklyBudget).fill("45");
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:testInfo.outputPath("03-evidence.png"),fullPage:true});
  await planning.getByRole("button",{name:content.previewPlan}).click();
  await expect(planning.getByText(content.previewTitle,{exact:true})).toBeVisible();
  await expect(planning.getByRole("heading",{name:/Hwa Chong Institution/})).toBeVisible();
  expect((await readPlan()).currentVersion).toBe(1);
  await planning.getByRole("button",{name:content.confirmPreview}).click();
  await expect(planning.getByText(content.saved,{exact:true})).toBeVisible();
  plan = await readPlan();
  expect(plan.currentVersion).toBe(2);
  expect(plan.current.snapshot.targetAssessment.slug).toBe("hwa-chong-institution");
  expect(plan.current.snapshot.targetAssessment.planningTarget).toBe(5);
  expect(plan.current.snapshot.targetAssessment.gap).toBe(2);
  expect(plan.current.snapshot.profile.studentGender).toBe("male");
  expect(plan.current.snapshot.learningStrategy.routes).toHaveLength(3);
  expect(patches.length).toBeGreaterThan(0);
  expect(patches.every(patch=>patch.fields.length<=3)).toBeTruthy();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:testInfo.outputPath("04-result.png"),fullPage:true});
  await planning.locator("summary").filter({hasText:getTaskExecutionContent("zh-SG").suggested}).click();
  await planning.locator("summary").filter({hasText:wizard.analysis}).click();
  await expect(planning.getByRole("heading",{name:wizard.route})).toBeVisible();
  await planning.locator("summary").filter({hasText:wizard.admission}).click();
  await expect(planning.getByText(strategyContent.identityHints.permanent_resident)).toBeVisible();
  await page.reload();
  await expect(planning.getByRole("heading",{name:wizard.titles[3]})).toBeVisible();
  await planning.getByRole("button",{name:wizard.adjust,exact:true}).click();
  await planning.getByRole("button",{name:wizard.next,exact:true}).click();
  await planning.getByRole("button",{name:wizard.next,exact:true}).click();
  await expect(planning.getByLabel(content.score)).toHaveValue("7");
  await planning.getByLabel(content.score).fill("6");
  await planning.getByRole("button",{name:content.previewPlan}).click();
  await expect(planning.getByRole("alert")).toContainText(strategyContent.statuses.conflict);
  await planning.getByRole("button",{name:content.cancelPreview}).click();
  expect((await readPlan()).currentVersion).toBe(2);
  await planning.getByRole("button",{name:wizard.history,exact:true}).click();
  const history=planning.getByLabel(content.history);
  const versions=await history.locator("option").allTextContents();
  await history.selectOption({label:versions.find(label=>label.startsWith("V1"))!});
  await expect(planning.getByText(content.preparationTitle,{exact:true})).toBeVisible();
  await expect(planning.getByRole("spinbutton")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
