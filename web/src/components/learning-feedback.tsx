"use client";

import Link from "next/link";
import { getTaskExecutionContent } from "@/lib/task-execution-content";
import { FormEvent, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle, CircleNotch, Info, PaperPlaneTilt, PencilSimple, Question, ShieldCheck, Sparkle, Target, WarningCircle } from "@phosphor-icons/react";
import type { LearningFeedback, LearningFeedbackCriterion, LearningFeedbackItem } from "@/lib/learning-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getLearningFeedbackContent, type LearningFeedbackContent } from "@/lib/learning-feedback-content";
import { localizedPath } from "@/lib/locale";
import { useLocale } from "./locale-provider";
import styles from "./learning-feedback.module.css";

function requestKey(prefix: string) {
  return createIdempotencyKey(prefix);
}

function subjectLabel(subject: string, content: LearningFeedbackContent) {
  return content.subjectNames[subject as keyof typeof content.subjectNames] ?? subject;
}

function purposeLabel(purpose: string, content: LearningFeedbackContent) {
  return content.purposeLabels[purpose] ?? purpose;
}

function criterionTone(criterion: LearningFeedbackCriterion) {
  if (criterion.maxScore > 0 && criterion.score >= criterion.maxScore) return styles.criterionGood;
  if (criterion.score > 0) return styles.criterionPartial;
  return styles.criterionNeedsWork;
}

function criterionLabel(criterion: LearningFeedbackCriterion, content: LearningFeedbackContent) {
  if (criterion.maxScore > 0 && criterion.score >= criterion.maxScore) return content.criterionMet;
  if (criterion.score > 0) return content.criterionPartial;
  return content.criterionNeedsWork;
}

function confidenceLabel(item: LearningFeedbackItem, content: LearningFeedbackContent) {
  if (item.reviewRequired || item.confidence < 0.7) return content.waitingReview;
  if (item.confidence >= 0.9) return content.highConfidence;
  return content.recommendedConfirm;
}

function responseText(item: LearningFeedbackItem, content: LearningFeedbackContent) {
  const value = item.response?.value;
  return value === undefined || value === null || String(value).trim() === "" ? content.unanswered : String(value);
}

export function LearningFeedbackView({ initialFeedback }: Readonly<{ initialFeedback: LearningFeedback }>) {
  const locale = useLocale();
  const content = getLearningFeedbackContent(locale);
  const [feedback, setFeedback] = useState(initialFeedback);
  const [selectedPosition, setSelectedPosition] = useState(Math.max(initialFeedback.items.length - 1, 0));
  const [correction, setCorrection] = useState("");
  const [correctionSaved, setCorrectionSaved] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState("");
  const [requestedScore, setRequestedScore] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const item = feedback.items[selectedPosition];
  const summary = useMemo(() => feedback.items.reduce((result, current) => ({ score: result.score + current.score, maxScore: result.maxScore + current.maxScore, answered: result.answered + (current.response?.value === undefined ? 0 : 1) }), { score: 0, maxScore: 0, answered: 0 }), [feedback.items]);
  const goodCriteria = item?.criteria.filter((criterion) => criterion.maxScore > 0 && criterion.score >= criterion.maxScore) ?? [];
  const needsWorkCriteria = item?.criteria.filter((criterion) => criterion.score < criterion.maxScore) ?? [];
  const canAppeal = Boolean(item?.reviewId && (item.reviewStatus === "approved" || item.reviewStatus === "rejected"));

  async function submitAppeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item?.reviewId || appealReason.trim().length === 0 || busy) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/grading/reviews/${encodeURIComponent(item.reviewId)}/appeal`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey("grading-appeal") }, body: JSON.stringify({ reason: appealReason.trim(), requestedScore: requestedScore.trim() === "" ? undefined : Number(requestedScore) }) });
      const payload = await response.json() as { data?: { status?: string }; error?: { code?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.code ?? "appeal failed");
      setFeedback((current) => ({ ...current, items: current.items.map((entry) => entry.attemptId === item.attemptId ? { ...entry, reviewStatus: "submitted" } : entry) }));
      setAppealOpen(false); setAppealReason(""); setRequestedScore(""); setNotice(content.appealSubmitted);
    } catch { setNotice(content.appealSubmitError); } finally { setBusy(false); }
  }

  if (!item) return <section className={styles.empty} aria-label={content.emptyAria}><WarningCircle size={28} /><h1>{content.emptyTitle}</h1><p>{content.emptyBody}</p><Link href={localizedPath(locale, "/learn")}>{content.backToLearning} <ArrowRight size={16} /></Link></section>;

  return <section className={styles.page} aria-label={content.emptyAria}>
    {notice && <div className={styles.notice} role="status"><Info size={18} />{notice}</div>}
    <header className={styles.header}><Link className={styles.back} href={localizedPath(locale, `/learn/session/${encodeURIComponent(feedback.sessionId)}`)} aria-label={content.backToPractice}><ArrowLeft size={23} /></Link><div><p>{subjectLabel(feedback.subject, content)} · {purposeLabel(feedback.purpose, content)}</p><strong>{content.questionProgress} {item.position} / {feedback.items.length}</strong><div className={styles.progressTrack}><span style={{ width: `${Math.max(5, Math.round((item.position / feedback.items.length) * 100))}%` }} /></div></div><Link className={styles.returnLink} href={localizedPath(locale, "/learn")}>{content.backToPractice} <ArrowRight size={17} /></Link></header>
    <div className={styles.layout}><main className={styles.main}>
      <section className={styles.summary}><div className={styles.summaryIcon}><CheckCircle size={44} weight="duotone" /></div><div><p className="eyebrow">{content.aiEyebrow}</p><h1>{item.score >= item.maxScore && item.maxScore > 0 ? content.summaryCorrect : goodCriteria.length > 0 ? content.summaryGood : content.summaryNeedsWork}</h1><div className={styles.scoreLine}><strong>{item.score} / {item.maxScore} {content.pointsUnit}</strong><span className={styles.totalScore}>{content.sessionTotal} {summary.score} / {summary.maxScore} {content.pointsUnit}</span><span className={item.masteryEligible ? styles.badgeGood : styles.badgePending}>{item.masteryEligible ? content.masteryEligible : content.masteryPending}</span><span className={item.confidence >= 0.9 && !item.reviewRequired ? styles.badgeGood : styles.badgePending}>{confidenceLabel(item, content)}</span></div></div></section>
      <div className={styles.insightGrid}><article className={styles.rightCard}><h2><CheckCircle size={20} />{content.correctTitle}</h2><p>{goodCriteria.length > 0 ? goodCriteria.map((criterion) => criterion.evidence || criterion.criterion).join("；") : content.correctEmpty}</p></article><article className={styles.errorCard}><h2><WarningCircle size={20} />{(item.score >= item.maxScore && item.maxScore > 0 ? content.methodTitle : content.errorTitle)}</h2><p>{item.feedback || (needsWorkCriteria.length > 0 ? needsWorkCriteria.map((criterion) => criterion.evidence || criterion.criterion).join("；") : content.errorFallback)}</p>{needsWorkCriteria.length > 0 && <span>{content.needsFixPrefix}{needsWorkCriteria[0].criterion}</span>}</article></div>
      <section className={styles.rubric} aria-labelledby="rubric-title"><div className={styles.sectionHeading}><div><p className="eyebrow">{content.evidenceEyebrow}</p><h2 id="rubric-title">{content.rubricTitle}</h2></div><span>{responseText(item, content)}</span></div><div className={styles.rubricTable}><div className={styles.rubricHeader}><span>{content.rubricCriterion}</span><span>{content.rubricScore}</span><span>{content.rubricEvidence}</span><span>{content.rubricExplanation}</span></div>{item.criteria.map((criterion, index) => <article key={criterion.id || `${criterion.criterion}-${index}`} className={criterionTone(criterion)}><strong>{index + 1}. {criterion.criterion}</strong><b>{criterion.score} / {criterion.maxScore}</b><span>{criterion.evidence || content.evidenceMissing}</span><small>{criterionLabel(criterion, content)}</small></article>)}</div></section>
      <section className={styles.correction} aria-labelledby="correction-title"><div><p className="eyebrow">{content.nextStepEyebrow}</p><h2 id="correction-title"><PencilSimple size={20} />{content.correctionTitle}</h2><p>{needsWorkCriteria.length > 0 ? `${content.needsFixPrefix}${needsWorkCriteria[0].criterion} ${content.correctionWithIssue}` : content.correctionRule}</p></div><div className={styles.correctionForm}><input aria-label={content.correctionInputLabel} value={correction} placeholder={content.correctionPlaceholder} onChange={(event) => { setCorrection(event.target.value); setCorrectionSaved(false); }} /><button type="button" disabled={!correction.trim()} onClick={() => setCorrectionSaved(true)}>{correctionSaved ? content.correctionSaved : content.correctionDone}</button></div>{correctionSaved && <p className={styles.localNote} role="status">{content.correctionLocalNote}</p>}</section>
      <div className={styles.mobileActions}><Link href={localizedPath(locale, "/plan")}>{getTaskExecutionContent(locale).reviewPlan}<ArrowRight size={17}/></Link><Link href={localizedPath(locale, "/learn")}><Question size={18} />{content.nextStepLink}</Link>{canAppeal && <button type="button" onClick={() => setAppealOpen((current) => !current)}><ShieldCheck size={18} />{content.appealAction}</button>}</div>
    </main><aside className={styles.side}><Link className={styles.returnLink} href={localizedPath(locale, "/plan")}>{getTaskExecutionContent(locale).reviewPlan}<ArrowRight size={17}/></Link>
      <section className={styles.updateCard}><h2><Target size={21} />{content.updateTitle}</h2><div><CheckCircle size={17} /><span>{content.correctnessEvidence}</span><b>{content.recorded}</b></div><div><CheckCircle size={17} /><span>{item.nodeTitle || content.currentAbility}</span><b>{item.masteryEligible ? content.building : content.waitingReview}</b></div><div><CheckCircle size={17} /><span>{content.commonError}</span><b>{needsWorkCriteria.length > 0 ? content.identified : content.none}</b></div><small>{content.onlyRelated}</small></section>
      <section className={styles.impactCard}><h2><Info size={21} />{content.impactTitle}</h2><strong>{item.masteryEligible ? content.evidenceAdded : content.evidenceIncreased}</strong><p>{item.masteryEligible ? content.impactBodyAdded : content.impactBodyPending}</p><div><span>{item.masteryEligible ? content.keepGoing : content.consecutivePasses}</span><span>+</span><span>{content.unseenRetest}</span></div></section>
      <section className={styles.nextCard}><h2><Sparkle size={21} />{content.nextTitle}</h2><strong>{content.nextStrong}</strong><p>{content.nextBody}</p><Link href={localizedPath(locale, "/learn")}>{content.reinforce} <ArrowRight size={17} /></Link></section>
      <section className={styles.appealCard}><div><h2><Question size={21} />{content.disagreeTitle}</h2><p>{item.reviewStatus === "submitted" || item.reviewRequired ? content.appealInProgress : canAppeal ? content.appealDuringReview : content.appealAvailable}</p></div>{canAppeal && <button type="button" onClick={() => setAppealOpen((current) => !current)}>{appealOpen ? content.collapse : content.appealAction}<ArrowRight size={16} /></button>}</section>
      <section className={styles.parentCard}><h2>{content.parentSummaryTitle}</h2><p>{goodCriteria.length > 0 ? `${content.parentGoodPrefix}${goodCriteria.map((criterion) => criterion.criterion).join(content.parentGoodJoin)}${content.parentGoodSuffix}` : content.parentNoGood}{needsWorkCriteria.length > 0 ? `${content.parentNeedsPrefix}${needsWorkCriteria[0].criterion}${content.parentNeedsSuffix}` : content.parentKeep}</p></section>
    </aside></div>
    {appealOpen && canAppeal && <form className={styles.appealForm} onSubmit={submitAppeal}><div><p className="eyebrow">APPEAL</p><h2>{content.appealTitle}</h2><p>{content.appealBody}</p></div><label>{content.appealReasonLabel}<textarea required maxLength={2000} value={appealReason} onChange={(event) => setAppealReason(event.target.value)} placeholder={content.appealReasonPlaceholder} /></label><label>{content.requestedScoreLabel}<input type="number" min="0" max={item.maxScore} step="0.5" value={requestedScore} onChange={(event) => setRequestedScore(event.target.value)} /></label><button type="submit" disabled={busy || !appealReason.trim()}>{busy ? <CircleNotch size={17} className={styles.spinner} /> : <PaperPlaneTilt size={17} />}{busy ? content.submittingAppeal : content.submitAppeal}</button></form>}
    <footer className={styles.aiBar}><span><Sparkle size={23} /></span><input aria-label={content.aiInputLabel} disabled placeholder={content.aiPlaceholder} /><button type="button" disabled aria-label={content.aiInputLabel}><PaperPlaneTilt size={18} /></button><Link href="#correction-title"><Question size={17} />{content.explainIssue}</Link><Link href={localizedPath(locale, "/learn")}><Question size={17} />{content.nextStepLink}</Link>{canAppeal && <button type="button" onClick={() => setAppealOpen((current) => !current)}><ShieldCheck size={17} />{content.appealAction}</button>}</footer>
    <nav className={styles.itemNav} aria-label={content.itemNavigation}>{feedback.items.map((entry, index) => <button key={entry.attemptId} type="button" className={index === selectedPosition ? styles.itemActive : ""} onClick={() => { setSelectedPosition(index); setCorrection(""); setCorrectionSaved(false); }}>{index + 1}<span>{entry.score}/{entry.maxScore}</span></button>)}</nav>
  </section>;
}
