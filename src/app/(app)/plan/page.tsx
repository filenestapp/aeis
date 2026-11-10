import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle, Circle, Info, ShieldCheck, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getPlanHomeContent } from "@/lib/plan-home-content";
import { getPlanningContent } from "@/lib/planning-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { resolveStudentList } from "@/lib/student-data";
import { resolveStudentGoals, resolveStudentPlan } from "@/lib/planning-data";
import { PersistedPlanning } from "@/components/persisted-planning";
import styles from "./plan.module.css";
import { resolveLearningHome } from "@/lib/learning-data";
import { LearningStudyPlan } from "@/components/learning-study-plan";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getPlanHomeContent(locale).title };
}

export default async function PlanHomePage() {
  const locale = await getRequestLocale();
  const content = getPlanHomeContent(locale);
  const planningContent = getPlanningContent(locale);
  const resolution = await resolveCurrentContext();
  if (resolution.state !== "authenticated") return null;
  const { family } = resolution.context;
  const familyName = family.isDefaultName ? content.familyFallback : family.displayName;
  const studentResolution = await resolveStudentList();
  const studentList = studentResolution.state === "ready" ? studentResolution.data : undefined;
  const currentStudent = studentList?.students.find((student) => student.id === studentList.currentStudentId) ?? studentList?.students[0];
  const profileComplete = currentStudent?.onboardingStatus === "completed";
  const profileStarted = Boolean(currentStudent);
  const [goalResolution, planResolution] = currentStudent && profileComplete
    ? await Promise.all([resolveStudentGoals(currentStudent.id), resolveStudentPlan(currentStudent.id)])
    : [{ state: "unavailable" as const }, { state: "unavailable" as const }];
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

  if (profileComplete && currentStudent) {
    const learning = await resolveLearningHome(currentStudent.id);
    return <div className={styles.focusPage}>
      {learning.state === "ready" && learning.data.studyPlan && <LearningStudyPlan studentId={currentStudent.id} plan={learning.data.studyPlan} />}
      {goalResolution.state === "ready" && planResolution.state === "ready"
        ? <PersistedPlanning key={currentStudent.id} student={currentStudent} initialGoals={goals} initialPlan={persistedPlan} />
        : <section className={styles.readinessCard} role="alert"><p>{planningContent.loadError}</p><a href={localizedPath(locale, "/plan")}>{planningContent.refreshPage}</a></section>}
    </div>;
  }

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
    {!profileComplete && <div className={styles.mainGrid}>
      <section className={styles.readinessCard}>
        <div className={styles.cardHeading}><div><h2>{content.readinessTitle}</h2><p>{studentResolution.state === "unavailable" ? content.studentUnavailable : readinessBody}</p></div><span className={styles.progress}>{completedSteps} / 5</span></div>
        <ol>{steps.map((step) => <li key={step.label} className={step.complete ? styles.done : ""}>{step.complete ? <CheckCircle size={22} weight="fill" /> : <Circle size={22} />}<span>{step.label}</span><small>{step.complete ? content.completed : content.pending}</small></li>)}</ol>
        <p className={styles.nextModule}><Info size={18} />{content.nextModule}</p>
        <div className={styles.actions}>{!profileComplete && studentResolution.state === "ready" && <Link className={styles.primaryAction} href={localizedPath(locale, "/onboarding/students/new")}>{profileAction}<ArrowRight size={18} /></Link>}<Link className={profileComplete ? styles.primaryAction : styles.secondaryAction} href={localizedPath(locale, "/pathways")}>{content.explorePathways}</Link><Link className={styles.secondaryAction} href={localizedPath(locale, "/schools")}>{content.exploreSchools}</Link></div>
      </section>
      <aside className={styles.explanation}><Info size={27} weight="duotone" /><h2>{content.privacyTitle}</h2><p>{content.privacyBody}</p></aside>
    </div>}
  </div>;
}
