"use client";
import Link from "next/link";
import { ArrowRight, CalendarCheck, CheckCircle, Info } from "@phosphor-icons/react";
import { useLocale } from "./locale-provider";
import { localizedPath } from "@/lib/locale";
import { getPlanningWizardContent } from "@/lib/planning-wizard-content";
import { getPlanningStrategyContent } from "@/lib/planning-strategy-content";
import type { LearningStrategy, SubjectALs, TargetAssessment } from "./planning-strategy";
import styles from "./planning-wizard.module.css";
import { TaskExecution } from "./task-execution";
import { getTaskExecutionContent } from "@/lib/task-execution-content";

export type PlanningSnapshot = {
  mode?: string;
  profile?: { stage?: string; scoreHigh?: number; ambition?: string; targetSchool?: string; profileVersion?: number; citizenship?: string; studentGender?: string; subjectALs?: SubjectALs; completedLearningSessions?:number };
  recommendations?: {slug:string; name:string; band:string; programme?:string; cutoffHigh?:number; academicYear?:string; gender?:string}[];
  limitations?: string[]; nextSteps?: string[]; targetAssessment?: TargetAssessment; learningStrategy?: LearningStrategy;
};

export function PlanningResult({ snapshot, onEdit,execution }: {snapshot: PlanningSnapshot; onEdit:(step:number)=>void;execution?:{studentId:string;goalId:string;version:number}}) {
  const locale=useLocale();
  const copy=getPlanningWizardContent(locale);
  const content=getPlanningStrategyContent(locale);
  const target=snapshot.targetAssessment;
  const strategy=snapshot.learningStrategy;
  const profile=snapshot.profile;
  const week=strategy?.weeks[0];
  const actionList=(actions: NonNullable<typeof week>["actions"]) => <ol className={styles.actionList}>{actions.map(action=> {
    const text=content.actions[action.code as keyof typeof content.actions];
    if(!text) return null;
    return <li key={action.code}><CalendarCheck size={21}/><div><strong>{text.title}</strong><p>{text.body}</p>{text.href.startsWith("#") ? <button type="button" onClick={()=>onEdit(2)}>{text.link}<ArrowRight size={15}/></button> : <Link href={localizedPath(locale,text.href)}>{text.link}<ArrowRight size={15}/></Link>}</div><span>{action.minutes} {content.minutes}</span></li>;
  })}</ol>;
  return <div className={styles.result}>
    <section className={styles.targetSummary} aria-label={content.targetTitle}>
      <div className={styles.targetTitle}><div><span>{copy.target}</span><h3>{target?.name || copy.none}{target?.programme && ` · ${target.programme}`}</h3></div>{target?.slug && <Link href={localizedPath(locale,`/schools/${target.slug}`)} aria-label={target.name}><ArrowRight size={24}/></Link>}</div>
      {target?.cutoffHigh != null ? <><dl className={styles.metrics}>{[profile?.scoreHigh ? `AL ${profile.scoreHigh}` : copy.unknown, `${target.academicYear} · AL ${target.cutoffHigh}`, target.planningTarget!=null ? `AL ${target.planningTarget}` : "—", target.gap??"—"].map((value,index)=><div key={index}><dt>{copy.metrics[index]}</dt><dd>{value}</dd></div>)}</dl><p className={styles.smallNote}><Info size={16}/>{copy.noGuarantee}</p></> : <p>{target?.status==="no_cutoff" ? content.noCutoff : target ? (target.status==="ambiguous" ? content.ambiguous : content.unresolved) : copy.unknownTarget}</p>}
      {target?.genderFit==="incompatible" && <p role="alert" className={styles.inlineError}>{content.genderFit.incompatible}</p>}
      {target?.status==="ambiguous" && <button type="button" className={styles.textButton} onClick={()=>onEdit(1)}>{copy.steps[1]}<ArrowRight size={16}/></button>}
    </section>
    {strategy?.evidenceStatus==="conflict" && <p className={styles.inlineError} role="alert">{content.statuses.conflict}<button type="button" onClick={()=>onEdit(2)}>{copy.steps[2]}</button></p>}
    {execution && <TaskExecution key={`${execution.studentId}:${execution.version}`} studentId={execution.studentId} goalId={execution.goalId} onReview={()=>onEdit(2)} baselineSessions={profile?.completedLearningSessions}/>}
    <details open={!execution}><summary>{getTaskExecutionContent(locale).suggested}</summary><div className={styles.resultColumns}>
      <section className={styles.weekPanel}><div className={styles.sectionTitle}><h3>{copy.firstWeek}</h3>{strategy && <span>{strategy.weeklyMinutes} {copy.weekly}</span>}</div>{week ? actionList(week.actions) : <p>{copy.evidenceMissing}</p>}{week && <p className={styles.smallNote}>{copy.days} · {week.reviewOn}{strategy?.budgetAssumed && ` · ${copy.proposed}`}</p>}
        {strategy?.weeks[1] && <details><summary>{copy.nextWeek}</summary>{actionList(strategy.weeks[1].actions)}<p className={styles.smallNote}>{copy.days} · {strategy.weeks[1].reviewOn}</p><p>{content.twoWeekHint}</p></details>}
      </section>
      <div className={styles.detailStack}>
        <details><summary>{copy.analysis}</summary><p>{content.statuses[strategy?.evidenceStatus as keyof typeof content.statuses] ?? content.statuses.incomplete}</p><p>{content.bufferHint}</p><dl className={styles.subjectReadout}>{Object.entries(content.subjects).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{profile?.subjectALs?.[key as keyof SubjectALs] ? `AL ${profile.subjectALs[key as keyof SubjectALs]}` : copy.unknown}</dd></div>)}</dl>{Boolean(strategy?.routes?.length) && <><h4>{copy.route}</h4><p>{content.routesHint}</p><ul>{strategy!.routes!.map((route,index)=><li key={index}>{route.changes.map(change=>`${content.subjects[change.subject]} AL ${change.currentAL} → ${change.nextAL}`).join(content.routeJoin)} = AL {route.projectedTotal}</li>)}</ul></>}<button type="button" className={styles.textButton} onClick={()=>onEdit(2)}>{copy.steps[2]}<ArrowRight size={16}/></button></details>
        <details><summary>{copy.admission}</summary><p>{target?.schoolGender && `${content.genderLabels[target.schoolGender as keyof typeof content.genderLabels] ?? target.schoolGender} · `}{content.genderFit[target?.genderFit as keyof typeof content.genderFit] ?? content.genderFit.unknown}</p><p>{content.identityHints[profile?.citizenship as keyof typeof content.identityHints]??content.identityHints.unknown}</p><p>{content.tieBreakers}</p><p>{content.caution}</p></details>
        <details><summary>{copy.alternatives} <span>{snapshot.recommendations?.length??0}</span></summary>{snapshot.recommendations?.length ? <ul className={styles.schoolList}>{snapshot.recommendations.map(school=><li key={school.slug}><Link href={localizedPath(locale,`/schools/${school.slug}`)}>{school.name}<ArrowRight size={16}/></Link><small>{school.programme} · {school.academicYear} · AL {school.cutoffHigh}{school.gender && ` · ${content.genderLabels[school.gender as keyof typeof content.genderLabels]??school.gender}`}</small></li>)}</ul> : <p>{copy.evidenceMissing}</p>}</details>
        <details><summary>{copy.review}</summary><p>{content.review}</p></details>
        <Link className={styles.primaryButton} href={localizedPath(locale,"/learn")}><CheckCircle size={19}/>{copy.learn}<ArrowRight size={18}/></Link>
      </div>
    </div></details>
  </div>;
}
