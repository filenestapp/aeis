"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle, UserCircle, ShieldCheck, WarningCircle } from "@phosphor-icons/react";
import { useLocale } from "@/components/locale-provider";
import { SchoolAutocomplete } from "@/components/school-autocomplete";
import { type SubjectALs } from "./planning-strategy";
import { PlanningResult, type PlanningSnapshot as Snapshot } from "./planning-result";
import { getPlanningWizardContent } from "@/lib/planning-wizard-content";
import { getPlanningStrategyContent } from "@/lib/planning-strategy-content";
import { isDecisionPlan, type DecisionPlan, type EducationGoal, type PersistedPlanVersion } from "@/lib/planning-contract";
import { isStudentProfile, type StudentProfile } from "@/lib/student-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getPlanningContent } from "@/lib/planning-content";
import { localizedPath } from "@/lib/locale";
import styles from "./planning-wizard.module.css";

type Operation = "next" | "save" | "generate" | "preview" | "confirm" | "history";
const targetSchoolLevels = ["secondary", "mixed"] as const;

function field(student: StudentProfile, key: string): string {
  const item = student.fields[key];
  return item?.status === "known" && item.value != null ? String(item.value) : "";
}

function subjectFields(student: StudentProfile): SubjectALs {
  const item = student.fields.subject_als;
  return item?.status === "known" && item.value && typeof item.value === "object" ? item.value as SubjectALs : {};
}

function equalSubjects(left: SubjectALs, right: SubjectALs): boolean {
  return (["english", "mathematics", "science", "mother_tongue"] as const).every((subject) => left[subject] === right[subject]);
}

class PlanningError extends Error {
  constructor(public code: string) { super(code); }
}

export function PersistedPlanning({ student, initialGoals, initialPlan }: Readonly<{
  student: StudentProfile;
  initialGoals: EducationGoal[];
  initialPlan: DecisionPlan | null;
}>) {
  const locale = useLocale();
  const content = getPlanningContent(locale);
  const strategyContent = getPlanningStrategyContent(locale);
  const wizard = getPlanningWizardContent(locale);
  const [wizardStep, setWizardStep] = useState(initialPlan?.current ? 3 : 0);
  const [furthestStep, setFurthestStep] = useState(initialPlan?.current ? 3 : 0);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    stepHeadingRef.current?.focus({ preventScroll: true });
  }, [wizardStep]);
  const router = useRouter();
  const [profile, setProfile] = useState(student);
  const [stage, setStage] = useState(student.currentStage ?? "other");
  const [score, setScore] = useState(field(student, "estimated_psle_score"));
  const [priority, setPriority] = useState(field(student, "planning_priority") || "balanced");
  const [target, setTarget] = useState(field(student, "target_school"));
  const [targetSlug, setTargetSlug] = useState(field(student, "target_school_slug"));
  const [subjects, setSubjects] = useState<SubjectALs>(subjectFields(student));
  const [budget, setBudget] = useState(field(student, "weekly_study_minutes"));
  const [citizenship, setCitizenship] = useState(field(student, "citizenship") || "unknown");
  const [studentGender, setStudentGender] = useState(field(student, "student_gender") || "unknown");
  const [goals, setGoals] = useState(initialGoals);
  const [plan, setPlan] = useState(initialPlan);
  const [busy, setBusy] = useState(false);
  const operationLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<{ snapshot: Snapshot; version: number } | null>(null);
  const [history, setHistory] = useState<PersistedPlanVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<PersistedPlanVersion | null>(null);
  const keys = useRef(new Map<string, string>());
  const lastAction = useRef<Operation | null>(null);
  const currentGoal = goals.find((goal) => goal.priority === "primary" && !["archived", "achieved"].includes(goal.state))
    ?? goals.find((goal) => !["archived", "achieved"].includes(goal.state));
  const supported = stage === "p5" || stage === "p6";

  const dirty = stage !== profile.currentStage || score !== field(profile, "estimated_psle_score")
    || priority !== (field(profile, "planning_priority") || "balanced") || target.trim() !== field(profile, "target_school")
    || targetSlug !== field(profile, "target_school_slug") || budget !== field(profile, "weekly_study_minutes") || !equalSubjects(subjects, subjectFields(profile))
    || citizenship !== (field(profile, "citizenship") || "unknown")
    || studentGender !== (field(profile, "student_gender") || "unknown");
  const snapshot = (preview?.snapshot ?? selectedVersion?.snapshot ?? plan?.current?.snapshot) as Snapshot | undefined;
  const preparation = snapshot?.mode === "preparation";
  const snapshotProfile = snapshot?.profile;
  const stale = !preview && !selectedVersion && snapshotProfile && (snapshotProfile.stage !== profile.currentStage
    || String(snapshotProfile.scoreHigh || "") !== field(profile, "estimated_psle_score")
    || (snapshotProfile.ambition ?? "balanced") !== (field(profile, "planning_priority") === "explore" ? "balanced" : field(profile, "planning_priority") || "balanced")
    || (snapshotProfile.targetSchool ?? "") !== field(profile, "target_school")
    || (snapshotProfile.studentGender ?? "") !== field(profile, "student_gender")
    || (snapshotProfile.profileVersion != null && snapshotProfile.profileVersion !== profile.profileVersion));

  function errorMessage(code: string) {
    if (code === "INVALID_SCORE") return content.invalidScore;
    if (code === "INVALID_SUBJECT_EVIDENCE") return strategyContent.invalidEvidence;
    if (code === "PLAN_STAGE_UNSUPPORTED") return content.unsupported;
    if (code === "PLAN_EVIDENCE_INSUFFICIENT") return content.unknownEvidence;
    if (code === "PLAN_CANDIDATES_INSUFFICIENT") return content.candidateError;
    if (code === "AUTH_SESSION_INVALID") return content.sessionError;
    if (code === "PLANNING_WRITE_DENIED") return content.deniedError;
    if (["STUDENT_PROFILE_VERSION_CONFLICT", "STUDENT_VERSION_CONFLICT", "GOAL_VERSION_CONFLICT", "PLAN_VERSION_CONFLICT", "PRIMARY_GOAL_EXISTS"].includes(code)) return content.conflictError;
    if (["STUDENT_PROFILE_FIELD_INVALID", "STUDENT_PROFILE_REQUEST_INVALID"].includes(code)) return wizard.validation;
    return content.serviceError;
  }

  async function request(path: string, method = "GET", body?: unknown) {
    const serialized = body === undefined ? undefined : JSON.stringify(body);
    const identity = `${method}:${path}:${serialized ?? ""}`;
    if (method !== "GET" && !keys.current.has(identity)) keys.current.set(identity, createIdempotencyKey("planning"));
    const response = await fetch(path, {
      method, body: serialized, signal: AbortSignal.timeout(120_000),
      headers: method === "GET" ? {} : { "Content-Type": "application/json", "Idempotency-Key": keys.current.get(identity)! },
    });
    const payload = await response.json();
    if (!response.ok) throw new PlanningError(payload.error?.code ?? "PLANNING_SERVICE_UNAVAILABLE");
    keys.current.delete(identity);
    return payload.data;
  }

  async function run(action: Operation) {
    if (operationLock.current) return;
    operationLock.current = true;
    setBusy(true); setError(null); setNotice(""); lastAction.current = action;
    try {
      if (action === "next") { await saveProfile(wizardStep); setWizardStep(wizardStep + 1); setFurthestStep(Math.max(furthestStep, wizardStep + 1)); }
      else if (action === "save") { await saveProfile(wizardStep); }
      else if (action === "generate") await generate();
      else if (action === "preview") await previewPlan();
      else if (action === "confirm") await confirmPreview();
      else await loadHistory();
    }
    catch (cause) { setError(cause instanceof PlanningError ? cause.code : "PLANNING_SERVICE_UNAVAILABLE"); }
    finally { operationLock.current = false; setBusy(false); }
  }

  async function saveProfile(step = wizardStep) {
    if (step === 2) {
      if (score && (!Number.isInteger(Number(score)) || Number(score) < 4 || Number(score) > 32)) throw new PlanningError("INVALID_SCORE");
      if (Object.values(subjects).some((al) => !Number.isInteger(al) || al < 1 || al > 8)
        || (budget && (!Number.isInteger(Number(budget)) || Number(budget) < 30 || Number(budget) > 600))) throw new PlanningError("INVALID_SUBJECT_EVIDENCE");
    }
    const valueField = (key: string, value: unknown) => value === "" || value === undefined
      ? { key, status: "unknown" as const }
      : { key, status: "known" as const, value };
    const groups = [
      [valueField("stage", stage), valueField("citizenship", citizenship === "unknown" ? "" : citizenship), valueField("student_gender", studentGender === "unknown" ? "" : studentGender)],
      [valueField("target_school", target.trim()), valueField("target_school_slug", targetSlug), valueField("planning_priority", priority)],
      [valueField("estimated_psle_score", score ? Number(score) : ""), valueField("subject_als", Object.keys(subjects).length ? subjects : ""), valueField("weekly_study_minutes", budget ? Number(budget) : "")],
    ];
    const fields = (groups[step] ?? []).filter(item => {
      const current = profile.fields[item.key];
      return !current || current.status !== item.status || JSON.stringify(current.value) !== JSON.stringify("value" in item ? item.value : undefined);
    });
    if (!fields.length) return;
    const data = await request(`/api/students/${profile.id}/profile`, "PATCH", {
      expectedVersion: profile.profileVersion, onboardingStep: profile.onboardingStep, fields,
    });
    if (!isStudentProfile(data)) throw new PlanningError("PLANNING_SERVICE_UNAVAILABLE");
    setProfile(data); setPreview(null); setNotice(wizard.saved);
  }

  async function ensureGoal() {
    if (currentGoal) return currentGoal;
    const goal = await request(`/api/students/${profile.id}/goals`, "POST", {
      goalType: "secondary_school", target: { stage: "secondary", scenario: "psle" }, owner: "shared", priority: "primary",
    }) as EducationGoal;
    if (!goal?.id) throw new PlanningError("PLANNING_SERVICE_UNAVAILABLE");
    setGoals((previous) => [goal, ...previous]);
    return goal;
  }

  function acceptPlan(data: { plan?: DecisionPlan }) {
    if (!isDecisionPlan(data?.plan)) throw new PlanningError("PLANNING_SERVICE_UNAVAILABLE");
    setWizardStep(3); setFurthestStep(3);
    setPlan(data.plan); setPreview(null); setSelectedVersion(null); setHistory([]); setNotice(content.saved);
    setGoals((previous) => previous.map((goal) => goal.id === data.plan!.goalId ? { ...goal, state: "active" } : goal));
    router.refresh();
  }

  async function generate() {
    if (!supported) throw new PlanningError("PLAN_STAGE_UNSUPPORTED");
    await saveProfile();
    const goal = await ensureGoal();
    acceptPlan(await request(`/api/students/${profile.id}/plans`, "POST", { goalId: goal.id, scenario: "psle" }));
  }

  async function previewPlan() {
    if (!plan) return;
    if (!supported) throw new PlanningError("PLAN_STAGE_UNSUPPORTED");
    await saveProfile();
    const data = await request(`/api/plans/${plan.id}/versions/preview`, "POST", {});
    if (!data?.preview) throw new PlanningError("PLANNING_SERVICE_UNAVAILABLE");
    setSelectedVersion(null); setPreview({ snapshot: data.preview, version: plan.currentVersion });
    setWizardStep(3); setFurthestStep(3);
  }

  async function confirmPreview() {
    if (!plan || !preview) return;
    acceptPlan(await request(`/api/plans/${plan.id}/versions/confirm`, "POST", { expectedVersion: preview.version, expectedProfileVersion: preview.snapshot.profile?.profileVersion }));
  }

  async function loadHistory() {
    if (!plan) return;
    const data = await request(`/api/plans/${plan.id}/versions`);
    if (!Array.isArray(data?.versions)) throw new PlanningError("PLANNING_SERVICE_UNAVAILABLE");
    setHistory(data.versions);
  }

  function submitProfile(event: FormEvent) {
    event.preventDefault();
    void run(wizardStep < 2 ? "next" : plan?.current ? "preview" : "generate");
  }

  function editStep(index: number) {
    if (busy) return;
    setWizardStep(index); setError(null); setNotice(""); setPreview(null); setSelectedVersion(null);
  }

  return <section className={styles.wizard} aria-label={content.eyebrow} aria-busy={busy}>
    <header className={styles.pageHeader}>
      <div><h1>{wizard.title}</h1><p>{wizard.subtitle}</p></div>
      <div className={styles.studentIdentity}><UserCircle size={28}/><div><strong>{profile.displayName}</strong><span>{content.stageOptions[stage as keyof typeof content.stageOptions] ?? stage}</span></div></div>
    </header>
    <nav className={styles.stepper} aria-label={wizard.progress}><ol>{wizard.steps.map((label,index) =>
      <li key={label} data-current={index===wizardStep} data-complete={index<wizardStep}><button type="button" disabled={busy || index>furthestStep || (index>wizardStep && dirty)} aria-current={index===wizardStep ? "step" : undefined} onClick={()=>editStep(index)}>
        <span className={styles.stepMarker}>{index<wizardStep ? <Check size={17} weight="bold"/> : index+1}</span><span>{label}</span>
      </button></li>)}</ol><p className={styles.mobileProgress}>{wizard.step} {wizardStep+1} / 4 · {wizard.steps[wizardStep]}</p></nav>
    {wizardStep<3 ? <div className={styles.formLayout}>
      <form id="planning-profile" className={styles.formPanel} onSubmit={submitProfile}>
        <div className={styles.stepHeading}><h2 ref={stepHeadingRef} tabIndex={-1}>{wizard.titles[wizardStep]}</h2><p>{wizard.descriptions[wizardStep]}</p></div>
        <fieldset disabled={busy} className={styles.fields}>
          {wizardStep===0 && <>
            <label>{content.stage}<select value={stage} onChange={event=>setStage(event.target.value as typeof stage)}>{Object.entries(content.stageOptions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
            <label>{strategyContent.citizenship}<select value={citizenship} onChange={event=>setCitizenship(event.target.value)}>{Object.entries(strategyContent.citizenshipOptions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
            <label>{strategyContent.gender}<select value={studentGender} onChange={event=>setStudentGender(event.target.value)}>{Object.entries(strategyContent.genderOptions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
            <p className={styles.fieldHint}>{wizard.genderHint}</p>
          </>}
          {wizardStep===1 && <>
            <div className={styles.fullField}><label htmlFor="plan-target-school">{content.targetSchool}</label><SchoolAutocomplete id="plan-target-school" value={target} allowedLevels={targetSchoolLevels} placeholder={content.targetPlaceholder} onChange={value=>{setTarget(value);setTargetSlug("");}} onSelect={school=>{setTarget(school.name);setTargetSlug(school.slug);}} /></div>
            {targetSlug && <div className={styles.selectedSchool}><CheckCircle size={20}/><span>{target}</span><button type="button" onClick={()=>{setTarget("");setTargetSlug("");}}>{wizard.remove}</button></div>}
            <label className={styles.exploreChoice}><input type="checkbox" checked={!target} onChange={event=>{if(event.target.checked){setTarget("");setTargetSlug("");}else document.getElementById("plan-target-school")?.focus();}}/>{wizard.explore}</label>
            <fieldset className={styles.preferences}><legend>{wizard.preference}</legend>{Object.entries(content.priorityOptions).filter(([value])=>value!=="explore").map(([value,label])=><label key={value}><input type="radio" name="priority" value={value} checked={priority===value || (value==="balanced" && priority==="explore")} onChange={()=>setPriority(value)}/>{label}</label>)}</fieldset>
          </>}
          {wizardStep===2 && <>
            <label>{content.score}<input type="number" min={4} max={32} step={1} value={score} placeholder={content.scorePlaceholder} onChange={event=>setScore(event.target.value)}/><small>{wizard.scoreHint}</small></label>
            <label>{strategyContent.weeklyBudget}<input type="number" min={30} max={600} step={1} value={budget} placeholder="90" onChange={event=>setBudget(event.target.value)}/><small>{wizard.timeHint}</small></label>
            <div className={styles.subjectFields}><p>{wizard.subjectHint}</p><div>{Object.entries(strategyContent.subjects).map(([key,label])=><label key={key}>{label} AL<select value={subjects[key as keyof SubjectALs]??""} onChange={event=>{const value={...subjects};if(event.target.value)value[key as keyof SubjectALs]=Number(event.target.value);else delete value[key as keyof SubjectALs];setSubjects(value);}}><option value="">{wizard.unknown}</option>{Array.from({length:8},(_,index)=><option key={index} value={index+1}>AL {index+1}</option>)}</select></label>)}</div></div>
          </>}
        </fieldset>
        {!supported && <p className={styles.inlineError}>{content.unsupported}<Link href={localizedPath(locale,"/pathways")}>{content.explore}</Link></p>}
        <footer className={styles.formFooter}><button type="button" className={styles.secondaryButton} disabled={busy || wizardStep===0} onClick={()=>editStep(wizardStep-1)}><ArrowLeft size={17}/>{wizard.back}</button>
          <button type="submit" className={styles.primaryButton} disabled={busy || !supported}>{busy ? wizard.saving : wizardStep<2 ? wizard.next : plan?.current ? content.previewPlan : content.generatePlan}<ArrowRight size={18}/></button>
        </footer>
        {dirty && <p className={styles.saveHint}>{wizard.unsaved}</p>}
      </form>
      <aside className={styles.contextRail}>
        <h3>{wizardStep===0 ? wizard.why : wizard.profile}</h3>
        {wizardStep===0 ? <p>{wizard.whyBody}</p> : <dl><div><dt>{content.stage}</dt><dd>{content.stageOptions[stage as keyof typeof content.stageOptions]??stage}</dd></div><div><dt>{strategyContent.citizenship}</dt><dd>{strategyContent.citizenshipOptions[citizenship as keyof typeof strategyContent.citizenshipOptions]}</dd></div><div><dt>{strategyContent.gender}</dt><dd>{strategyContent.genderOptions[studentGender as keyof typeof strategyContent.genderOptions]}</dd></div></dl>}
        {wizardStep===2 && <div className={styles.railTarget}><span>{wizard.target}</span><strong>{target || wizard.none}</strong></div>}
        <p className={styles.privateNote}><ShieldCheck size={18}/>{wizard.privacy}</p>
        {plan?.current && <button type="button" className={styles.textButton} disabled={busy} onClick={()=>{setWizardStep(3);setError(null);}}>{wizard.savedPlan}<ArrowRight size={16}/></button>}
      </aside>
    </div> : snapshot && <div className={styles.resultsPanel}>
      <header className={styles.resultHeading}><div><h2 ref={stepHeadingRef} tabIndex={-1}>{wizard.titles[3]}</h2><p>{wizard.descriptions[3]}</p></div><button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>editStep(0)}>{wizard.adjust}</button></header>
      {preview && <div className={styles.previewBanner}><strong>{content.previewTitle}</strong><p>{wizard.retained}</p><div className={styles.previewActions}><button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>setPreview(null)}>{content.cancelPreview}</button><button type="button" className={styles.primaryButton} disabled={busy} onClick={()=>void run("confirm")}>{content.confirmPreview}<Check size={18}/></button></div></div>}
      {selectedVersion && <p className={styles.smallNote}>{content.historicalVersion}</p>}
      {stale && <p className={styles.inlineNotice}>{content.staleProfile}</p>}
      {preparation && <p className={styles.inlineNotice}>{content.preparationTitle}</p>}
      <PlanningResult snapshot={snapshot} onEdit={editStep} execution={!preview && !selectedVersion && plan?.current ? {studentId:profile.id,goalId:plan.goalId,version:plan.currentVersion}:undefined}/>
      <div className={styles.history}><button type="button" disabled={busy} className={styles.textButton} onClick={()=>void run("history")}>{wizard.history}</button>{history.length>0 && <label>{content.history}<select value={selectedVersion?.id??"current"} onChange={event=>setSelectedVersion(history.find(item=>item.id===event.target.value)??null)}><option value="current">{content.currentVersion} · V{plan?.currentVersion}</option>{history.map(item=><option key={item.id} value={item.id}>V{item.version} · {new Date(item.createdAt).toLocaleDateString(locale)}</option>)}</select></label>}<span>{content.version} V{selectedVersion?.version??plan?.currentVersion}</span></div>
    </div>}
    {error && <div role="alert" className={styles.error}><WarningCircle size={22}/><div><strong>{wizard.errorTitle}</strong><p>{errorMessage(error)}</p></div>{error==="AUTH_SESSION_INVALID" ? <Link href={localizedPath(locale,"/login")}>{content.signIn}</Link> : error.endsWith("VERSION_CONFLICT") ? <button type="button" onClick={()=>window.location.reload()}>{content.refreshPage}</button> : <button type="button" disabled={busy} onClick={()=>lastAction.current && void run(lastAction.current)}>{content.retry}</button>}</div>}
    {notice && (wizardStep===3 || !dirty) && <p role="status" className={styles.saved}><CheckCircle size={17}/>{notice}</p>}
  </section>;
}
