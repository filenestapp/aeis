import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle, Circle, Info, ShieldCheck, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { resolveCurrentContext } from "@/lib/auth-session";
import { planHomeContent as content } from "@/lib/plan-home-content.zh-SG";
import { resolveStudentList } from "@/lib/student-data";
import { resolveStudentGoals, resolveStudentPlan } from "@/lib/planning-data";
import { resolveStudentGrowth } from "@/lib/growth-data";
import { PersistedPlanning } from "@/components/persisted-planning";
import { BottleneckPanel } from "@/components/bottleneck-panel";
import styles from "./plan.module.css";

export const metadata: Metadata = { title: "我的规划" };

export default async function PlanHomePage() {
  const resolution = await resolveCurrentContext();
  if (resolution.state !== "authenticated") return null;
  const { family } = resolution.context;
  const familyName = family.isDefaultName ? content.familyFallback : family.displayName;
  const studentResolution = await resolveStudentList();
  const studentList = studentResolution.state === "ready" ? studentResolution.data : undefined;
  const currentStudent = studentList?.students.find((student) => student.id === studentList.currentStudentId) ?? studentList?.students[0];
  const profileComplete = currentStudent?.onboardingStatus === "completed";
  const profileStarted = Boolean(currentStudent);
  const [goalResolution, planResolution, growthResolution] = currentStudent && profileComplete
    ? await Promise.all([resolveStudentGoals(currentStudent.id), resolveStudentPlan(currentStudent.id), resolveStudentGrowth(currentStudent.id)])
    : [{ state: "unavailable" as const }, { state: "unavailable" as const }, { state: "unavailable" as const }];
  const goals = goalResolution.state === "ready" ? goalResolution.data : [];
  const persistedPlan = planResolution.state === "ready" ? planResolution.data : null;
  const hasGoal = goals.some((goal) => goal.state !== "archived");
  const steps = [
    { label: content.steps.identity, complete: true },
    { label: content.steps.family, complete: true },
    { label: content.steps.student, complete: profileComplete },
    { label: content.steps.goal, complete: hasGoal },
    { label: content.steps.plan, complete: Boolean(persistedPlan?.current) },
  ];
  const completedSteps = steps.filter((step) => step.complete).length;
  const readinessBody = profileComplete ? content.readyBody : profileStarted ? content.draftBody : content.readinessBody;
  const profileAction = profileStarted ? content.continueProfile : content.createProfile;

  return <div className={styles.page}>
    <header className={styles.hero}>
      <p className="eyebrow">{content.eyebrow}</p>
      <h1>{content.title}</h1>
      <p>{content.description}</p>
    </header>
    <section className={styles.contextGrid} aria-label={content.familyLabel}>
      <article><UsersThree size={25} weight="duotone" /><div><span>{content.familyLabel}</span><strong>{familyName}</strong><small>{family.memberCount} {content.memberLabel}</small></div></article>
      <article><ShieldCheck size={25} weight="duotone" /><div><span>{currentStudent ? content.studentLabel : content.roleLabel}</span><strong>{currentStudent?.displayName ?? content.ownerRole}</strong><small>{currentStudent ? profileComplete ? content.profileReady : content.profileInProgress : content.ownerRole}</small></div></article>
    </section>
    <div className={styles.mainGrid}>
      <section className={styles.readinessCard}>
        <div className={styles.cardHeading}><div><p className="eyebrow">01 · ONBOARDING</p><h2>{content.readinessTitle}</h2><p>{studentResolution.state === "unavailable" ? content.studentUnavailable : readinessBody}</p></div><span className={styles.progress}>{completedSteps} / 5</span></div>
        <ol>{steps.map((step) => <li key={step.label} className={step.complete ? styles.done : ""}>{step.complete ? <CheckCircle size={22} weight="fill" /> : <Circle size={22} />}<span>{step.label}</span><small>{step.complete ? content.completed : content.pending}</small></li>)}</ol>
        <p className={styles.nextModule}><Info size={18} />{content.nextModule}</p>
        <div className={styles.actions}>{!profileComplete && studentResolution.state === "ready" && <Link className={styles.primaryAction} href="/onboarding/students/new">{profileAction}<ArrowRight size={18} /></Link>}<Link className={profileComplete ? styles.primaryAction : styles.secondaryAction} href="/pathways">{content.explorePathways}</Link><Link className={styles.secondaryAction} href="/schools">{content.exploreSchools}</Link></div>
      </section>
      <aside className={styles.explanation}><Info size={27} weight="duotone" /><h2>{content.privacyTitle}</h2><p>{content.privacyBody}</p></aside>
    </div>
    {currentStudent && profileComplete && goalResolution.state === "ready" && planResolution.state === "ready" && <PersistedPlanning studentId={currentStudent.id} initialGoals={goals} initialPlan={persistedPlan} />}
    {currentStudent && profileComplete && growthResolution.state === "ready" && <BottleneckPanel studentId={currentStudent.id} initialGrowth={growthResolution.data} />}
  </div>;
}
