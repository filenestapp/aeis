import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { PersistedPlanning } from "./persisted-planning";
import { getPlanningWizardContent } from "@/lib/planning-wizard-content";
import { getPlanningStrategyContent } from "@/lib/planning-strategy-content";
import { planningContent } from "@/lib/planning-content.zh-SG";
import type { StudentProfile } from "@/lib/student-contract";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));

it("saves a legacy profile step within the API field limit and retains input on failure", async()=>{
  const copy=getPlanningWizardContent("zh-SG");
  const strategy=getPlanningStrategyContent("zh-SG");
  const profile: StudentProfile={id:"legacy-student",familyId:"family",displayName:"Legacy student",currentStage:"p5",status:"active",onboardingStatus:"completed",onboardingStep:5,profileVersion:4,completeness:{completedGroups:4,totalGroups:5,percent:80},fields:{},createdAt:"2026-01-01",updatedAt:"2026-01-01"};
  let first=true;
  const fetchMock=vi.fn(async(_url:string,request:RequestInit)=>{
    if(first){first=false;return new Response(JSON.stringify({error:{code:"STUDENT_SERVICE_UNAVAILABLE"}}),{status:503});}
    const body=JSON.parse(String(request.body));
    return new Response(JSON.stringify({data:{...profile,profileVersion:5,fields:Object.fromEntries(body.fields.map((field:{key:string})=>[field.key,field]))}}));
  });
  vi.stubGlobal("fetch",fetchMock);
  vi.stubGlobal("scrollTo",vi.fn());
  const user=userEvent.setup();
  render(<PersistedPlanning student={profile} initialGoals={[]} initialPlan={null}/>);
  await user.selectOptions(screen.getByRole("combobox",{name:strategy.gender}),"female");
  await user.click(screen.getByRole("button",{name:copy.next}));
  await expect(screen.findByRole("alert")).resolves.toBeDefined();
  expect(screen.getByRole("heading",{name:copy.titles[0]})).toBeVisible();
  expect(screen.getByRole("combobox",{name:strategy.gender})).toHaveValue("female");
  await user.click(screen.getByRole("button",{name:planningContent.retry}));
  await waitFor(()=>expect(screen.getByRole("heading",{name:copy.titles[1]})).toBeVisible());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const attempts=fetchMock.mock.calls.map(call=>({body:JSON.parse(String(call[1].body)),headers:call[1].headers as Record<string,string>}));
  expect(attempts[0].body.fields).toHaveLength(3);
  expect(attempts[0].body.fields).toContainEqual({key:"student_gender",status:"known",value:"female"});
  expect(attempts[0].headers["Idempotency-Key"]).toBe(attempts[1].headers["Idempotency-Key"]);
  expect(attempts[0].body.expectedVersion).toBe(4);
});
