"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle, Clock, Flag, Lightbulb, Target, TrendUp, WarningCircle } from "@phosphor-icons/react";
import { useLocale } from "@/components/locale-provider";
import type { EducationGoal } from "@/lib/planning-contract";
import type { StudentGrowth, GrowthTask } from "@/lib/growth-contract";
import type { LearningHome } from "@/lib/learning-contract";
import { getStudentTodayContent } from "@/lib/student-today-content";
import { localizedPath } from "@/lib/locale";
import styles from "./student-today.module.css";
import { TaskExecution } from "./task-execution";

type TodayTask = {
  title: string;
  description: string;
  minutes: number;
  href: string;
  kind: "practice" | "task" | "diagnostic";
  reason?: string;
};

function taskFromData(content: ReturnType<typeof getStudentTodayContent>, growth?: StudentGrowth, learning?: LearningHome): TodayTask | undefined {
  if (learning?.recommendedPractice) {
    return {
      title: `${content.reviewPrefix}${learning.recommendedPractice.nodeTitle}`,
      description: learning.recommendedPractice.reason,
      minutes: 15,
      href: "/learn",
      kind: "practice",
      reason: learning.recommendedPractice.nodeTitle,
    };
  }
  if (learning?.recommendedTask) {
    return {
      title: learning.recommendedTask.title,
      description: learning.recommendedTask.description,
      minutes: learning.recommendedTask.estimatedMinutes,
      href: "/learn",
      kind: "task",
    };
  }
  const task = growth?.tasks.find((item) => item.status !== "completed" && item.status !== "skipped");
  if (task) return growthTask(task);
  if (learning?.availableSubjects.length) {
    return {
      title: content.diagnosticTitle,
      description: content.diagnosticDescription,
      minutes: 15,
      href: "/learn",
      kind: "diagnostic",
    };
  }
  return undefined;
}

function growthTask(task: GrowthTask): TodayTask {
  return { title: task.title, description: task.description, minutes: task.estimatedMinutes, href: "/plan", kind: "task" };
}

function goalLabel(content: ReturnType<typeof getStudentTodayContent>, goal?: EducationGoal) {
  if (!goal) return content.goalFallback;
  return content.goalTypes[goal.goalType as keyof typeof content.goalTypes] ?? goal.goalType;
}

function bottleneckLabel(content: ReturnType<typeof getStudentTodayContent>, category?: string) {
  if (!category) return undefined;
  return content.bottlenecks[category as keyof typeof content.bottlenecks] ?? category;
}

export function StudentToday({ studentName, growth, learning, goal, hasPlan,studentId }: Readonly<{
  studentName: string;
  studentId?: string;
  growth?: StudentGrowth;
  learning?: LearningHome;
  goal?: EducationGoal;
  hasPlan: boolean;
}>) {
  const locale = useLocale();
  const content = getStudentTodayContent(locale);
  const task = taskFromData(content, growth, learning);
  const analytics = learning?.analytics?.summary;
  const bottleneck = bottleneckLabel(content, growth?.activeBottleneck?.category);
  const completedTasks = growth?.tasks.filter((item) => item.status === "completed").length ?? 0;
  const totalTasks = growth?.tasks.length ?? 0;
  const nextMilestone = learning?.reviewDueCount
    ? content.nextReview
    : !learning?.analytics?.summary.confirmedAttempts
      ? content.nextDiagnostic
      : hasPlan ? content.nextPlan : content.nextPlan;

  return <section className={styles.page}>
    <header className={styles.hero}>
      <div><p className="eyebrow">{content.eyebrow}</p><h1>{content.title}</h1><p>{content.description}</p><span className={styles.student}>{content.currentStudentPrefix}{studentName}</span></div>
      <div className={styles.heroMark}><Target size={34} weight="duotone" /></div>
    </header>

    {studentId && Boolean(growth?.tasks.length) && <TaskExecution studentId={studentId} goalId={goal?.id}/>}
    {!(studentId && growth?.tasks.length) && <div className={styles.grid}>
      <section className={styles.taskCard} aria-labelledby="today-task-title">
        <div className={styles.cardLabel}><Flag size={18} weight="duotone" /><span>{content.todayTask}</span></div>
        {task ? <><div className={styles.taskHeading}><div><h2 id="today-task-title">{task.title}</h2><p>{task.description}</p></div><span className={styles.duration}><Clock size={16} />{task.minutes} {content.minutes}</span></div><div className={styles.taskFooter}><span className={styles.taskKind}>{task.kind === "practice" ? content.openLearning : content.actionKind}</span><Link className={styles.primaryAction} href={localizedPath(locale, task.href)}>{content.startTask}<ArrowRight size={17} /></Link></div></> : <div className={styles.emptyTask}><CheckCircle size={30} weight="duotone" /><div><h2 id="today-task-title">{content.noTaskTitle}</h2><p>{content.noTaskBody}</p></div><Link className={styles.secondaryAction} href={localizedPath(locale, hasPlan ? "/plan" : "/learn")}>{hasPlan ? content.openPlan : content.openLearning}<ArrowRight size={17} /></Link></div>}
      </section>

      <aside className={styles.whyCard} aria-labelledby="why-task-title">
        <div className={styles.cardLabel}><Lightbulb size={18} weight="duotone" /><span>{content.whyTitle}</span></div>
        {bottleneck ? <><h2 id="why-task-title">{content.bottleneckPrefix}{bottleneck}</h2><p>{growth?.activeBottleneck?.priorityReason || growth?.activeBottleneck?.hypothesis || content.goalBody}</p><Link href={localizedPath(locale, "/plan")}>{content.openPlan}<ArrowRight size={16} /></Link></> : <><h2 id="why-task-title">{content.goalBody}</h2><p>{hasPlan ? content.nextPlan : content.nextDiagnostic}</p><Link href={localizedPath(locale, hasPlan ? "/plan" : "/learn")}>{hasPlan ? content.openPlan : content.openLearning}<ArrowRight size={16} /></Link></>}
      </aside>
    </div>}

    <div className={styles.lowerGrid}>
      <section className={styles.evidenceCard} aria-labelledby="progress-title">
        <div className={styles.sectionHeading}><div><p className="eyebrow">{content.progressTitle}</p><h2 id="progress-title">{content.progressHeading}</h2></div><TrendUp size={24} weight="duotone" /></div>
        <div className={styles.metrics}><div><strong>{analytics?.activeDays ?? 0}</strong><span>{content.activeDays}</span></div><div><strong>{analytics?.confirmedAttempts ?? 0}</strong><span>{content.confirmedAttempts}</span></div><div><strong>{analytics?.completedSessions ?? 0}</strong><span>{content.completion}</span></div></div>
        {totalTasks > 0 && <p className={styles.taskProgress}><CheckCircle size={16} />{completedTasks} / {totalTasks} {content.completedSuffix}</p>}
      </section>

      <section className={styles.goalCard} aria-labelledby="goal-title">
        <div className={styles.sectionHeading}><div><p className="eyebrow">{content.goalTitle}</p><h2 id="goal-title">{goalLabel(content, goal)}</h2></div><Target size={24} weight="duotone" /></div>
        <p>{goal ? `${goal.state === "active" ? content.goalActive : content.goalExploring} · ${content.goalBody}` : content.goalBody}</p>
        <Link href={localizedPath(locale, "/plan")}>{content.openPlan}<ArrowRight size={16} /></Link>
      </section>

      <section className={styles.milestoneCard} aria-labelledby="milestone-title">
        <div className={styles.sectionHeading}><div><p className="eyebrow">{content.nextTitle}</p><h2 id="milestone-title">{nextMilestone}</h2></div><WarningCircle size={24} weight="duotone" /></div>
        <p>{learning?.reviewDueCount ? `${learning.reviewDueCount} ${content.dueSuffix}` : content.goalBody}</p>
        <Link href={localizedPath(locale, learning?.reviewDueCount ? "/learn" : "/plan")}>{learning?.reviewDueCount ? content.openLearning : content.openPlan}<ArrowRight size={16} /></Link>
      </section>
    </div>
  </section>;
}
