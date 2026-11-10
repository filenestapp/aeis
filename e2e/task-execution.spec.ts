import { expect,test } from "@playwright/test";
import { getTaskExecutionContent } from "../src/lib/task-execution-content";
import { learningContent } from "../src/lib/learning-content.zh-SG";
import { getWrongAnswerContent } from "../src/lib/wrong-answer-content";

const copy=getTaskExecutionContent("zh-SG");

test("runs and resumes a planning task, grades answers, and returns to live learning evidence",async({page,baseURL},testInfo)=>{
  test.setTimeout(90000);
  const origin=new URL(baseURL!).origin;
  const headers={Origin:origin,"Content-Type":"application/json"};
  const challenge=await page.request.post("/api/auth/challenges",{headers,data:{email:`execution-ui-${testInfo.project.name}-${Date.now()}@example.test`}});
  expect(challenge.ok()).toBeTruthy();
  const challengeData=(await challenge.json()).data;
  const token=new URL(challengeData.devVerifyUrl,origin).searchParams.get("token");
  expect((await page.request.post("/api/auth/verify",{headers,data:{token}})).ok()).toBeTruthy();
  const created=await page.request.post("/api/students",{headers:{...headers,"Idempotency-Key":`student-${Date.now()}`},data:{displayName:"Execution UI Student",consent:{accepted:true,policyVersion:"2026-08-16"}}});
  expect(created.status()).toBe(201);
  const student=(await created.json()).data;
  const profile=await page.request.patch(`/api/students/${student.id}/profile`,{headers:{...headers,"Idempotency-Key":`profile-${Date.now()}`},data:{expectedVersion:1,onboardingStep:5,completeOnboarding:true,fields:[
    {key:"stage",status:"known",value:"p6"},{key:"citizenship",status:"known",value:"singapore_citizen"},{key:"student_gender",status:"known",value:"male"},{key:"postal_code",status:"unknown"},{key:"current_school",status:"unknown"},{key:"estimated_psle_score",status:"known",value:12},{key:"planning_priority",status:"known",value:"balanced"},
  ]}});
  expect(profile.ok()).toBeTruthy();
  const goal=await page.request.post(`/api/students/${student.id}/goals`,{headers:{...headers,"Idempotency-Key":`goal-${Date.now()}`},data:{goalType:"secondary_school",target:{stage:"secondary"}}});
  expect(goal.status()).toBe(201);
  const goalId=(await goal.json()).data.id;
  const plan=await page.request.post(`/api/students/${student.id}/plans`,{headers:{...headers,"Idempotency-Key":`plan-${Date.now()}`},data:{goalId}});
  expect(plan.status()).toBe(201);
  await page.goto("/zh-SG/plan");
  const execution=page.getByRole("region",{name:copy.title});
  await expect(execution.getByText(copy.titles["growth.diagnostic.profile"],{exact:true})).toBeVisible();
  await execution.getByRole("button",{name:copy.manualDone,exact:true}).click();
  await expect(execution.getByRole("button",{name:copy.undo,exact:true})).toBeVisible();
  await execution.locator("li").filter({hasText:copy.titles["growth.diagnostic.math"]}).getByRole("button",{name:copy.start}).click();
  await page.waitForURL(/\/learn\/session\//);
  const sessionURL=page.url();
  const sessionId=new URL(sessionURL).pathname.split("/").pop();
  await page.goto("/zh-SG/plan");
  await expect(execution.getByRole("button",{name:copy.resume})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("execution-in-progress.png"),fullPage:true});
  await execution.getByRole("button",{name:copy.resume}).click();
  await page.waitForURL(sessionURL);
  const session=(await (await page.request.get(`/api/learning/sessions/${sessionId}`)).json()).data;
  expect(session.attempts.length).toBeGreaterThan(0);
  for(let index=0;index<session.attempts.length;index++){
    const attempt=session.attempts[index];
    await expect(page.getByRole("heading",{name:attempt.question.stem,exact:true})).toBeVisible();
    if(attempt.question.itemType==="mcq")await page.getByRole("radio").first().check();
    else if(attempt.question.itemType==="numeric")await page.getByRole("spinbutton",{name:learningContent.numericLabel}).fill("0");
    else await page.getByRole("textbox",{name:learningContent.answerLabel}).fill("Test response");
    if(index<session.attempts.length-1)await page.getByRole("button",{name:learningContent.nextQuestion,exact:true}).click();
  }
  await page.getByRole("button",{name:learningContent.submitAnswer,exact:true}).click();
  await page.getByRole("link",{name:learningContent.viewFeedback,exact:true}).click();
  await page.waitForURL(/\/feedback$/);
  await page.goto("/zh-SG/plan");
  await expect(execution.getByText(copy.newEvidence)).toBeVisible();
  await expect(execution.getByRole("link",{name:new RegExp(copy.feedback)})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("execution-after-feedback.png"),fullPage:true});
  await page.goto("/zh-SG/wrong-answers");
  await expect(page.getByRole("heading",{name:getWrongAnswerContent("zh-SG").title})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.goto("/zh-SG/learn");
  await page.getByRole("button",{name:new RegExp(learningContent.stageAssessment)}).click();
  await expect(page.getByRole("button",{name:learningContent.submit,exact:true})).toBeVisible();
  await page.goto("/zh-SG/student/today");
  await expect(page.getByRole("region",{name:copy.title})).toBeVisible();
});
