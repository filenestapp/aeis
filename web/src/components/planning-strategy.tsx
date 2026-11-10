"use client";

import Link from "next/link";
import { Buildings } from "@phosphor-icons/react";
import { useLocale } from "./locale-provider";
import { getPlanningStrategyContent } from "@/lib/planning-strategy-content";
import { localizedPath } from "@/lib/locale";
import styles from "./persisted-planning.module.css";

export type SubjectALs = Partial<Record<"english" | "mathematics" | "science" | "mother_tongue", number>>;
export type TargetAssessment = { name: string; slug?: string; status: string; gap?: number; cutoffHigh?: number; planningTarget?: number; bufferAL?: number; cutoffPosition?: string; academicYear?: string; programme?: string; schoolGender?: string; genderFit?: string; matches?: {name: string; slug: string}[] };
export type LearningStrategy = {
  evidenceStatus: string; knownSubjects: number; subjectTotal?: number; weeklyMinutes: number; budgetAssumed: boolean;
  scenarios: {subject: keyof SubjectALs; currentAL: number; nextAL: number; remainingGap: number}[];
  routes?: {changes: {subject: keyof SubjectALs; currentAL: number; nextAL: number}[]; projectedTotal: number}[];
  weeks: {week: number; reviewOn: string; actions: {code: string; minutes: number}[]}[];
};

export function PlanningEvidenceFields({ subjects, budget, disabled, onSubjectsChange, onBudgetChange, showBudget = true, compact = false }: Readonly<{
  subjects: SubjectALs; budget: string; disabled: boolean; onSubjectsChange: (value: SubjectALs) => void; onBudgetChange: (value: string) => void; showBudget?: boolean; compact?: boolean;
}>) {
  const content = getPlanningStrategyContent(useLocale());
  return <div className={`${styles.evidenceFields} ${compact ? styles.compactEvidence : ""}`}>
    {!compact && <><h3>{content.evidenceTitle}</h3><p className={styles.hint} id="subject-evidence-hint">{content.evidenceHint}</p></>}
    <fieldset className={styles.profileFields} disabled={disabled} aria-describedby={!compact ? "subject-evidence-hint" : undefined}>
      {Object.entries(content.subjects).map(([key, label]) => <label key={key}>{label} AL<select value={subjects[key as keyof SubjectALs] ?? ""} onChange={(event) => {
        const next = { ...subjects }; if (event.target.value) next[key as keyof SubjectALs] = Number(event.target.value); else delete next[key as keyof SubjectALs]; onSubjectsChange(next);
      }}><option value="">{content.unknown}</option>{Array.from({length:8}, (_,index) => index+1).map((al) => <option key={al} value={al}>AL {al}</option>)}</select></label>)}
    </fieldset>
    {showBudget && <div className={`${styles.profileFields} ${styles.timeBudget}`}><label>{content.weeklyBudget}<input disabled={disabled} type="number" min={30} max={600} step={1} value={budget} placeholder="90" onChange={(event) => onBudgetChange(event.target.value)} /></label><p className={styles.hint}>{content.budgetHint}</p></div>}
  </div>;
}

export function PlanningStrategy({ target, strategy, estimate, citizenship, subjects, budget, disabled, onSubjectsChange, onBudgetChange, onSelectTarget }: Readonly<{
  target?: TargetAssessment; strategy?: LearningStrategy; estimate?: number; citizenship?: string; subjects: SubjectALs; budget: string; disabled: boolean; onSubjectsChange: (value: SubjectALs) => void; onBudgetChange: (value: string) => void; onSelectTarget: (school: {name:string; slug:string}) => void;
}>) {
  const locale = useLocale();
  const content = getPlanningStrategyContent(locale);
  return <div className={styles.strategy}>
    <section className={styles.targetAssessment} aria-label={content.targetTitle}>
      <div className={styles.targetHeader}><div className={styles.targetIcon}><Buildings size={25} weight="duotone" /></div><div><span className={styles.hint}>{content.targetTitle}</span><h3>{target?.name || content.targetAbsent}{target?.programme && ` · ${target.programme}`}</h3>{target?.schoolGender && <p className={styles.targetSchoolType}>{content.genderLabels[target.schoolGender as keyof typeof content.genderLabels] ?? target.schoolGender} · {content.genderFit[target.genderFit as keyof typeof content.genderFit] ?? content.genderFit.unknown}</p>}</div></div>
      {target && (target.status === "historical_reference" || target.status === "gender_incompatible") ? <>
        <dl className={styles.targetMetrics}><div><dt>{content.estimate}</dt><dd>{estimate ? `AL ${estimate}` : content.unknown}</dd></div><div><dt>{target.academicYear} · {content.reference}</dt><dd>AL {target.cutoffHigh}</dd></div><div><dt>{content.planningTarget}</dt><dd>{target.planningTarget != null ? `AL ${target.planningTarget}` : "—"}</dd></div><div><dt>{content.gap}</dt><dd>{target.planningTarget != null ? target.gap ?? "—" : "—"}</dd></div></dl>
        <p>{content.bufferHint}</p>
        {target.cutoffPosition && <strong>{content.cutoffPositions[target.cutoffPosition as keyof typeof content.cutoffPositions]}</strong>}
        {target.status === "gender_incompatible" && <p className={styles.genderMismatch}>{content.genderFit.incompatible}</p>}
        {target.gap === 0 && target.planningTarget != null && <p>{content.noGap}</p>}
      </> : target && <p>{target.status === "ambiguous" ? content.ambiguous : target.status === "no_cutoff" ? content.noCutoff : content.unresolved}</p>}
      {target?.matches?.map((school) => <button disabled={disabled} type="button" className={styles.secondaryButton} key={school.slug} onClick={() => onSelectTarget(school)}>{school.name}</button>)}
      <p className={styles.targetCaution}>{content.caution}</p>
      {target?.schoolGender && <p className={`${styles.genderFit} ${target.genderFit === "incompatible" ? styles.genderMismatch : ""}`}><strong>{content.genderLabels[target.schoolGender as keyof typeof content.genderLabels] ?? target.schoolGender}</strong> · {content.genderFit[target.genderFit as keyof typeof content.genderFit] ?? content.genderFit.unknown}</p>}
      {target?.slug && <Link href={localizedPath(locale, `/schools/${target.slug}`)}>{target.name} →</Link>}
    </section>
    <PlanningEvidenceFields subjects={subjects} budget={budget} disabled={disabled} compact showBudget={false} onSubjectsChange={onSubjectsChange} onBudgetChange={onBudgetChange} />
    <div className={styles.identityNotice}><strong>{content.citizenship}: {content.citizenshipOptions[citizenship as keyof typeof content.citizenshipOptions] ?? content.citizenshipOptions.unknown}</strong><p>{content.identityHints[citizenship as keyof typeof content.identityHints] ?? content.identityHints.unknown}</p><p>{content.tieBreakers}</p></div>
    {strategy && <>
      <h3 className={styles.actionsHeading}>{content.weeksTitle}</h3><p className={styles.hint}>{strategy.weeklyMinutes} {content.minutes} / {content.weekly} · {strategy.budgetAssumed ? content.assumed : content.confirmed}</p>
      <div className={styles.weekGrid}>{strategy.weeks.map((week) => <section className={styles.weekCard} key={week.week}><h4><span className={styles.stepNumber}>{week.week}</span>{week.week === 1 ? content.week1 : content.week2}</h4><ol>{week.actions.map((action) => {
        const text = content.actions[action.code as keyof typeof content.actions];
        return text && <li key={action.code}><div><strong>{text.title}</strong><span>{action.minutes} {content.minutes}</span></div><p>{text.body}</p><Link href={text.href.startsWith("#") ? text.href : localizedPath(locale, text.href)}>{text.link} →</Link></li>;
      })}</ol><small>{content.reviewOn} · {week.reviewOn}</small></section>)}</div>
      <div className={styles.reviewCriteria}><strong>{content.twoWeekHint}</strong><p>{content.review}</p></div>
      <section className={styles.evidenceSummary}><h3>{content.evidenceStatus}</h3><span className={styles.versionBadge}>{strategy.knownSubjects}/4 {content.knownSubjects}{strategy.subjectTotal != null && ` · ${content.total} ${strategy.subjectTotal}`}</span>
        <p role={strategy.evidenceStatus === "conflict" ? "alert" : undefined}>{content.statuses[strategy.evidenceStatus as keyof typeof content.statuses] ?? content.statuses.incomplete}</p>
        {Boolean(strategy.routes?.length) && <><h4>{content.routesTitle}</h4><p className={styles.hint}>{content.routesHint}</p><ul className={styles.routeOptions}>{strategy.routes!.map((route, index) => <li key={index}><strong>{route.changes.map((change) => `${content.subjects[change.subject]} AL ${change.currentAL} → ${change.nextAL}`).join(content.routeJoin)}</strong><span>{content.routeTotal}: {route.projectedTotal}</span></li>)}</ul></>}
        {strategy.scenarios.length > 0 && <><h4>{content.scenariosTitle}</h4><p className={styles.hint}>{content.scenariosHint}</p><ul className={styles.scenarioGrid}>{strategy.scenarios.map((scenario) => <li key={scenario.subject}><span>{content.subjects[scenario.subject]}</span><strong>AL {scenario.currentAL} → AL {scenario.nextAL}</strong><small>{content.remaining}: {scenario.remainingGap}</small></li>)}</ul></>}
      </section>
    </>}
  </div>;
}
