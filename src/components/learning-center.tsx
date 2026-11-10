"use client";

import Link from "next/link";
import { PhotoGrading } from "./photo-grading";
import { LearningStudyPlan } from "./learning-study-plan";
import { getLearningToolsContent } from "@/lib/learning-tools-content";
import { useState } from "react";
import { ArrowRight, BookOpen, CalendarBlank, ChartLineUp, CheckCircle, CircleNotch, Clock, Flag, Info, ListBullets, Notebook, Play, Sparkle, WarningCircle } from "@phosphor-icons/react";
import type { LearningAttempt, LearningHome, LearningResult, LearningSession, LearningSubject } from "@/lib/learning-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getLearningContent, type LearningContent } from "@/lib/learning-content";
import { localizedPath } from "@/lib/locale";
import { useLocale } from "./locale-provider";
import styles from "./learning-center.module.css";
import { learningRequestForTask } from "@/lib/task-execution";
import { getTaskExecutionContent } from "@/lib/task-execution-content";

function key(prefix: string) {
  return createIdempotencyKey(prefix);
}

function answerValue(attempt: LearningAttempt): string {
  const value = attempt.response?.value;
  return value === undefined || value === null ? "" : String(value);
}

function normalizeAnswer(attempt: LearningAttempt, value: string) {
  return attempt.question.itemType === "numeric" ? { value: value.trim() === "" ? "" : Number(value) } : { value };
}

function masteryClass(state: string, styleMap: { readonly [key: string]: string }) {
  if (state === "secure") return styleMap.mastery_secure;
  if (state === "needs_review") return styleMap.mastery_needs_review;
  if (state === "unseen") return styleMap.mastery_unseen;
  return styleMap.mastery_developing;
}

function sessionLabel(sessionType: string, content: LearningContent) {
  if (sessionType === "practice") return content.practice;
  if (sessionType === "reassessment") return content.reassessment;
  if (sessionType === "stage_check") return content.stageAssessment;
  if (sessionType === "whole_paper") return content.wholePaper;
  return content.diagnostic;
}

function sessionPurpose(session: LearningSession, content: LearningContent) {
  if (session.sessionType === "stage_check") return content.stageCheckPurpose;
  if (session.sessionType === "whole_paper") return content.wholePaperPurpose;
  return session.purpose;
}

function trendDate(value: string) {
  return value.length >= 10 ? value.slice(5, 10).replace("-", "/") : value;
}

function reviewCompletedLabel(dueAt: string, completedAt: string, content: LearningContent) {
  return completedAt < dueAt ? content.reviewCompletedEarly : content.reviewCompleted;
}

function subjectName(subject: LearningSubject, content: LearningContent) {
  return content.subjectNames[subject as keyof typeof content.subjectNames] ?? subject;
}

export function LearningCenter({ studentId, initialHome }: Readonly<{ studentId: string; initialHome: LearningHome }>) {
  const locale = useLocale();
  const content = getLearningContent(locale);
  const weekLabels = content.weekLabels;
  const toolsCopy = getLearningToolsContent(locale);
  const [home, setHome] = useState(initialHome);
  const [subject, setSubject] = useState<LearningSubject>(initialHome.availableSubjects.some((item) => item.subject === "mathematics") ? "mathematics" : initialHome.availableSubjects[0]?.subject ?? "mathematics");
  const [session, setSession] = useState<LearningSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<LearningResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startSession(requestedType?: "diagnostic" | "practice" | "stage_check" | "whole_paper", formId?: string) {
    if (busy) return;
    const assessment = formId ? (home.assessments ?? []).find(item => item.id === formId) : undefined;
    const sessionSubject = assessment?.subject ?? subject;
    if (!home.availableSubjects.some(item=>item.subject===sessionSubject)) {setError(content.subjectNotReady);return;}
    setBusy("start"); setError(null); setResult(null);
    const recommended = home.recommendedTask;
    const taskRequest = recommended ? learningRequestForTask({id:recommended.id,taskType:recommended.taskType??"",metadata:recommended.metadata??{}}) : undefined;
    const task = !assessment && taskRequest?.subject===sessionSubject && (!requestedType || requestedType===taskRequest.sessionType) ? recommended : undefined;
    const practice = (home.recommendedPractice?.subject ?? "mathematics") === sessionSubject ? home.recommendedPractice : undefined;
    const taskType = task?.taskType;
    const sessionType = requestedType ?? (taskType === "reassessment" ? "reassessment" : taskType === "practice" || taskType === "review" ? "practice" : "diagnostic");
    const taskNodeKey = task?.metadata?.nodeKey;
    const nodeKey = requestedType === "practice" ? practice?.nodeKey : typeof taskNodeKey === "string" ? taskNodeKey : undefined;
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/learning`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key("learning-session") },
        body: JSON.stringify({ subject: sessionSubject, sessionType, formId, taskId: task?.id, knowledgeNodeKey: nodeKey, limit: sessionType === "diagnostic" ? 3 : 1 }),
      });
      const payload = await response.json() as { data?: LearningSession; error?: { code?: string } };
      if (!response.ok || !payload.data) { setError(payload.error?.code === "LEARNING_GOAL_REQUIRED" ? content.goalRequired : payload.error?.code === "LEARNING_SUBJECT_NOT_READY" ? content.subjectNotReady : content.serviceError); return; }
      if (sessionType === "whole_paper") { window.location.assign(localizedPath(locale,`/learn/session/${payload.data.id}`)); return; }
      setSession(payload.data);
      setAnswers(Object.fromEntries(payload.data.attempts.map((attempt) => [attempt.id, answerValue(attempt)])));
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function saveAttempt(attempt: LearningAttempt) {
    const value = answers[attempt.id] ?? "";
    if (!value.trim()) { setError(content.emptyAnswer); return false; }
    setBusy(`save:${attempt.id}`); setError(null);
    try {
      const response = await fetch(`/api/learning/attempts/${encodeURIComponent(attempt.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", "Idempotency-Key": key("learning-answer") },
        body: JSON.stringify({ response: normalizeAnswer(attempt, value) }),
      });
      if (!response.ok) { setError(content.serviceError); return false; }
      setSession((current) => current ? { ...current, attempts: current.attempts.map((item) => item.id === attempt.id ? { ...item, status: "saved", response: normalizeAnswer(attempt, value) } : item) } : current);
      return true;
    } catch { setError(content.serviceError); return false; } finally { setBusy(null); }
  }

  async function submit() {
    if (!session || busy) return;
    setBusy("submit"); setError(null);
    try {
      for (const attempt of session.attempts) {
        const saved = await saveAttempt(attempt);
        if (!saved) return;
      }
      const response = await fetch(`/api/learning/sessions/${encodeURIComponent(session.id)}/submit`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key("learning-submit") }, body: "{}",
      });
      const payload = await response.json() as { data?: LearningResult; error?: { code?: string } };
      if (!response.ok || !payload.data) { setError(content.serviceError); return; }
      setResult(payload.data);
      setSession((current) => current ? { ...current, status: "graded" } : current);
      setHome((current) => current.recommendedTask?.id === session.taskId ? { ...current, recommendedTask: { ...current.recommendedTask!, status: "completed" } } : current);
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  const recommendedRequest = home.recommendedTask ? learningRequestForTask({id:home.recommendedTask.id,taskType:home.recommendedTask.taskType??"",metadata:home.recommendedTask.metadata??{}}) : undefined;
  const task = recommendedRequest?.subject === subject ? home.recommendedTask : undefined;
  const practice = (home.recommendedPractice?.subject ?? "mathematics") === subject ? home.recommendedPractice : undefined;
  const availableSubjects = home.availableSubjects.filter((item) => item.subject === "mathematics" || item.subject === "english" || item.subject === "science");
  const stageAssessment = (home.assessments ?? []).find((item) => item.formKind === "stage_check" && item.mode === "online" && item.subject === subject);
  const executionCopy = getTaskExecutionContent(locale);
  const taskCode = task?.metadata?.code as keyof typeof executionCopy.titles;
  const taskTitle = task ? executionCopy.titles[taskCode] ?? task.title : undefined;
  const taskDescription = task ? executionCopy.descriptions[taskCode] ?? task.description : undefined;
  const recentFeedback = home.sessions.filter(item => item.status === "graded").slice(0, 4);
  const pendingReviewCount = home.analytics?.summary.dueReviews ?? home.reviewDueCount;

  if (!session && !availableSubjects.length) return <section className={styles.center} aria-label={content.eyebrow}><h2>{content.subjectNotReady}</h2><Link href={localizedPath(locale,"/plan")}>{content.backToPlan}<ArrowRight size={17}/></Link>{home.sessions.filter(item=>item.status==="graded").map(item=><p key={item.id}><Link href={localizedPath(locale,`/learn/session/${item.id}/feedback`)}>{executionCopy.feedback} · {item.updatedAt.slice(0,10)}</Link></p>)}</section>;

  return <section className={styles.center} aria-label={content.eyebrow}>
    {error && <div role="alert" className={styles.error}><WarningCircle size={18} />{error}</div>}
    {!session && <>
      <section className={styles.recommendation} aria-labelledby="learning-recommendation-title">
        <div className={styles.recommendationIcon}><Flag size={30} weight="duotone" /></div>
        <div className={styles.recommendationCopy}><p className={styles.label}>{task ? content.recommended : content.diagnostic}</p><h2 id="learning-recommendation-title">{taskTitle ?? content.diagnosticTitle}</h2><p>{taskDescription ?? content.noTask}</p><div className={styles.recommendationMeta}><span>{task ? `${task.estimatedMinutes} ${content.minutes}` : `3 ${content.question} · 10 ${content.minutes}`}</span>{task && <span>{task.status === "in_progress" ? content.progressSaved : content.evidenceStart}</span>}</div></div>
        <button type="button" className={styles.primary} disabled={Boolean(busy)} onClick={() => startSession()}>{busy === "start" ? <CircleNotch size={18} className={styles.spinner} /> : <Play size={18} weight="fill" />}{busy === "start" ? content.starting : task ? content.startRecommended : content.startDiagnostic}</button>
      </section>

      <div className={styles.dashboardGrid}>
        <div className={styles.mainColumn}>
          <section className={styles.panel} aria-labelledby="learning-entry-title"><div className={styles.panelHeading}><div><p className="eyebrow">{content.entryEyebrow}</p><h2 id="learning-entry-title">{content.entryTitle}</h2></div><BookOpen size={23} weight="duotone" /></div><div className={styles.entryList}><button type="button" onClick={() => startSession("diagnostic")} disabled={Boolean(busy)}><span className={styles.entryIcon}><Flag size={22} /></span><strong>{content.diagnosticEntry}</strong><span>{content.diagnosticEntryBody}</span><small>{content.diagnosticDuration}</small><ArrowRight size={17} /></button><button type="button" aria-label={content.startPractice} onClick={() => startSession("practice")} disabled={Boolean(busy || !practice)}><span className={styles.entryIcon}><CalendarBlank size={22} /></span><strong>{content.dailyPractice}</strong><span>{practice?.nodeTitle ?? content.todayFocus}</span><small>{content.dailyPracticeDuration}</small><ArrowRight size={17} /></button><Link href={localizedPath(locale, "/wrong-answers")}><span className={styles.entryIcon}><Notebook size={22} /></span><strong>{content.reviewErrors}</strong><span>{pendingReviewCount ? `${pendingReviewCount} ${content.reviewErrorsDue}` : content.reviewErrorsEmpty}</span><small>{content.reviewDuration}</small><ArrowRight size={17} /></Link>{stageAssessment ? <button type="button" onClick={() => startSession("stage_check", stageAssessment.id)} disabled={Boolean(busy)}><span className={styles.entryIcon}><ChartLineUp size={22} /></span><strong>{content.stageAssessment}</strong><span>{content.stageAssessmentBody}</span><small>{content.stageAssessmentAction} · {stageAssessment.questionCount} {content.assessmentQuestions} · {stageAssessment.durationMinutes} {content.minutes}</small><ArrowRight size={17} /></button> : <Link href={localizedPath(locale, "/plan")}><span className={styles.entryIcon}><ChartLineUp size={22} /></span><strong>{content.stageAssessment}</strong><span>{content.stageAssessmentBody}</span><small>{content.stageAssessmentUnavailable}</small><ArrowRight size={17} /></Link>}</div></section>
          <section className={styles.panel} aria-labelledby="subject-mastery-title"><div className={styles.subjectTabs} role="tablist" aria-label={content.subjectLabel}>{availableSubjects.map((item) => <button type="button" role="tab" aria-selected={subject === item.subject} className={subject === item.subject ? styles.subjectActive : ""} onClick={() => setSubject(item.subject)} key={`${item.subject}-${item.syllabusVersion}`}>{subjectName(item.subject, content)}</button>)}</div><div className={styles.panelHeading}><div><p className="eyebrow">{content.subjectEyebrow}</p><h2 id="subject-mastery-title">{content.subjectTitle}</h2></div><span className={styles.evidenceHint}>{home.mastery.filter(item=>!item.subject||item.subject===subject).length} {content.masteryCountSuffix}</span></div>{home.mastery.length > 0 ? <div className={styles.skillList}>{home.mastery.filter(item => !item.subject || item.subject === subject).slice(0, 12).map((item) => <div className={styles.skillRow} key={item.nodeKey}><span className={styles.skillChevron}>⌄</span><strong>{item.nodeTitle}</strong><span className={masteryClass(item.state, styles)}>{content.masteryStates[item.state as keyof typeof content.masteryStates] ?? item.state}</span><small>{item.confirmedCount} {content.evidenceCount}</small></div>)}</div> : <p className={styles.emptyCopy}>{content.masteryEmpty}</p>}</section>
          <section className={styles.panel} aria-labelledby="recent-feedback-title"><div className={styles.panelHeading}><div><p className="eyebrow">{content.recentFeedbackEyebrow}</p><h2 id="recent-feedback-title">{content.recentFeedbackTitle}</h2></div><Info size={21} weight="duotone" /></div>{recentFeedback.length > 0 ? <div className={styles.feedbackList}>{recentFeedback.map((item) => <Link href={localizedPath(locale, `/learn/session/${item.id}/feedback`)} key={item.id}><span className={styles.feedbackDate}>{trendDate(item.updatedAt)}</span><strong>{subjectName(item.subject, content)} · {sessionLabel(item.sessionType, content)}</strong><small>{content.reviewCompleted}</small><ArrowRight size={15} /></Link>)}</div> : <p className={styles.emptyCopy}>{content.recentFeedbackEmpty}</p>}</section>
        </div>
        <aside className={styles.sideColumn}>
          <section className={styles.panel} aria-labelledby="goal-link-title"><div className={styles.panelHeading}><div><p className="eyebrow">{content.planEyebrow}</p><h2 id="goal-link-title">{content.planConnectionTitle}</h2></div><Flag size={22} weight="duotone" /></div><p className={styles.goalTitle}>{content.currentGoal}</p><strong className={styles.goalValue}>{taskTitle ?? content.noGoal}</strong><p className={styles.goalBody}>{content.planConnectionBody}</p><Link className={styles.textLink} href={localizedPath(locale, "/plan")}>{content.viewPlan} <ArrowRight size={15} /></Link></section>
          <section className={styles.panel} aria-labelledby="weekly-plan-title"><div className={styles.panelHeading}><div><p className="eyebrow">{content.weekEyebrow}</p><h2 id="weekly-plan-title">{content.weekTitle}</h2></div><CalendarBlank size={22} weight="duotone" /></div><div className={styles.weekSummary}><strong>{home.analytics?.summary.plannedMinutes ?? 0} {content.minutes}</strong><span>{content.plannedMinutesLabel}</span></div><div className={styles.weekRow}>{weekLabels.map((label, index) => <div className={index === 0 ? styles.weekDayActive : styles.weekDay} key={label}><strong>{content.weekDayPrefix}{label}</strong><span>{home.analytics ? content.scheduledLabel : "—"}</span></div>)}</div><p className={styles.scheduleNote}>{content.taskReason}</p></section>
          <section className={styles.panel} id="review-queue" aria-labelledby="pending-title"><div className={styles.panelHeading}><div><p className="eyebrow">{content.nextActionsEyebrow}</p><h2 id="pending-title">{content.nextActionsTitle}</h2></div><Sparkle size={22} weight="duotone" /></div><div className={styles.pendingList}><Link href="#review-queue"><span><Sparkle size={17} />{home.analytics?.summary.scheduledReviews ?? 0} {content.aiSuggestions}</span><ArrowRight size={15} /></Link><Link href="#review-queue"><span><Notebook size={17} />{pendingReviewCount} {content.dueErrors}</span><ArrowRight size={15} /></Link><Link href={localizedPath(locale, "/plan")}><span><CheckCircle size={17} />{content.familyReview}</span><ArrowRight size={15} /></Link></div></section>
          <PhotoGrading studentId={studentId} />
          {home.studyPlan && <LearningStudyPlan studentId={studentId} plan={home.studyPlan} />}
          <section className={styles.panel}><h2>{toolsCopy.mock}</h2><p>{toolsCopy.mockNote}</p>{(home.assessments ?? []).filter(item=>item.formKind==="whole_paper").map(form=><button type="button" key={form.id} disabled={Boolean(busy)} onClick={()=>void startSession("whole_paper",form.id)}>{form.title} · {form.questionCount} {content.assessmentQuestions} · {form.durationMinutes} {content.minutes}</button>)}</section>
        </aside>
      </div>

      {home.analytics && <section className={styles.analytics} aria-label={content.analytics}><div className={styles.analyticsHeading}><div><h2>{content.analytics}</h2><p>{content.analyticsWindow} · {home.analytics.summary.ratio === undefined ? content.insufficientEvidence : `${Math.round(home.analytics.summary.ratio * 100)}% ${content.evidenceTrend}`}</p></div><span>{home.analytics.summary.dueReviews} {content.reviewDue}</span></div><div className={styles.analyticsSummary}><article><strong>{home.analytics.summary.activeDays}</strong><span>{content.activeDays}</span></article><article><strong>{home.analytics.summary.completedSessions}</strong><span>{content.completedSessions}</span></article><article><strong>{home.analytics.summary.confirmedAttempts}</strong><span>{content.confirmedAttempts}</span></article><article><strong>{home.analytics.summary.plannedMinutes}</strong><span>{content.plannedMinutes}</span></article></div><div className={styles.reviewStats}><span>{content.startedReviews} <strong>{home.analytics.summary.startedReviews}</strong></span><span>{content.completedReviews} <strong>{home.analytics.summary.completedReviews}</strong></span><span>{content.completedOnTime} <strong>{home.analytics.summary.completedOnTime}</strong></span></div><div className={styles.trend}><h3>{content.learningTrend}</h3>{home.analytics.trend.length === 0 ? <p className={styles.analyticsEmpty}>{content.noTrend}</p> : <div className={styles.trendList}>{home.analytics.trend.map((point) => { const maxSessions = Math.max(...home.analytics!.trend.map((item) => item.sessions), 1); return <div key={point.date} className={styles.trendRow}><time dateTime={point.date}>{trendDate(point.date)}</time><div className={styles.trendBar} aria-label={`${point.date}: ${point.sessions} ${content.completedSessions}`}><span style={{ width: `${Math.max(8, Math.round((point.sessions / maxSessions) * 100))}%` }} /></div><small>{point.confirmed} {content.evidenceTrend}</small></div>; })}</div>}</div>{home.analytics.reviews.length > 0 && <div className={styles.reviewQueue}><h3>{content.reviewQueue}</h3><ul>{home.analytics.reviews.slice(0, 4).map((review) => <li key={review.nodeKey}><div><strong>{review.nodeTitle}</strong><span>{review.reason}</span></div><small>{review.daysOverdue > 0 ? `${content.daysOverdue} ${review.daysOverdue}` : review.status === "due" && Date.parse(review.dueAt) <= Date.parse(home.analytics!.to) ? content.dueToday : `${content.queuedReview} · ${trendDate(review.dueAt)}`}</small></li>)}</ul></div>}{home.analytics.history.length > 0 && <div className={styles.reviewQueue}><h3>{content.reviewHistory}</h3><ul>{home.analytics.history.slice(0, 4).map((review) => <li key={`${review.nodeKey}-${review.completedAt}`}><div><strong>{review.nodeTitle}</strong><span>{review.daysOverdue > 0 ? `${content.daysOverdue} ${review.daysOverdue}` : reviewCompletedLabel(review.dueAt, review.completedAt, content)}</span></div><small>{content.reviewCompleted}</small></li>)}</ul></div>}</section>}
      {home.sessions.length > 0 && <section className={styles.sessions}><div className={styles.panelHeading}><div><p className="eyebrow">{content.activeSession}</p><h2>{content.activeSession}</h2></div><ListBullets size={21} /></div><ul className={styles.sessionList}>{home.sessions.slice(0, 4).map((item) => <li key={item.id}><div><strong>{sessionLabel(item.sessionType, content)}</strong><span>{item.status} · {subjectName(item.subject, content)}</span></div>{item.status === "graded" && <Link href={localizedPath(locale, `/learn/session/${encodeURIComponent(item.id)}/feedback`)}>{content.viewFeedback}<ArrowRight size={15} /></Link>}{item.status === "in_progress" && <Link href={localizedPath(locale, `/learn/session/${encodeURIComponent(item.id)}`)}>{content.resume}<ArrowRight size={15} /></Link>}</li>)}</ul></section>}
      <div className={styles.aiBar}><span><Sparkle size={22} /></span><input aria-label={content.aiInputLabel} placeholder={content.aiPlaceholder} /><button type="button" disabled aria-label={content.sendQuestion}><ArrowRight size={18} /></button><Link href={localizedPath(locale, "/plan")}>{content.startDiagnosticLink} <Flag size={16} /></Link><Link href={localizedPath(locale, "/wrong-answers")}>{content.reviewErrorsLink} <Notebook size={16} /></Link><Link href={localizedPath(locale, "/plan")}>{content.adjustMinutesLink} <Clock size={16} /></Link></div>
    </>}
    {session && !result && <div className={styles.session}><div className={styles.sessionHeading}><div><p className={styles.label}>{sessionLabel(session.sessionType, content)}</p><h2>{sessionPurpose(session, content)}</h2><p>{session.plannedMinutes} {content.minutes}</p></div><span className={styles.progress}>{session.attempts.length} {content.questionOf} {session.attempts.length}</span></div><ol className={styles.questions}>{session.attempts.map((attempt) => <li key={attempt.id} className={styles.question}><span className={styles.questionNumber}>{content.question}{attempt.position}</span><h3>{attempt.question.stem}</h3>{attempt.question.itemType === "mcq" ? <div className={styles.options} aria-label={content.optionsLabel}>{attempt.question.options.map((option) => <label key={option.id} className={styles.option}><input type="radio" name={`attempt-${attempt.id}`} value={option.id} checked={answers[attempt.id] === option.id} onChange={(event) => setAnswers((current) => ({ ...current, [attempt.id]: event.target.value }))} />{option.id}. {option.label}</label>)}</div> : <input className={styles.numberInput} type="number" step="any" value={answers[attempt.id] ?? ""} aria-label={content.numericLabel} placeholder={content.numericLabel} onChange={(event) => setAnswers((current) => ({ ...current, [attempt.id]: event.target.value }))} />}<div className={styles.questionFooter}><small>{attempt.question.estimatedMinutes} {content.minutes} · {attempt.question.nodeTitle}</small><button type="button" className={styles.saveButton} disabled={busy === `save:${attempt.id}` || busy === "submit"} onClick={() => saveAttempt(attempt)}>{busy === `save:${attempt.id}` ? <CircleNotch size={14} className={styles.spinner} /> : <CheckCircle size={15} />}{content.save}</button></div></li>)}</ol><div className={styles.sessionActions}><button type="button" className={styles.primary} disabled={busy === "submit"} onClick={submit}>{busy === "submit" ? <CircleNotch size={18} className={styles.spinner} /> : <ArrowRight size={18} />}{busy === "submit" ? content.submitting : content.submit}</button><Link className={styles.secondary} href={localizedPath(locale, "/plan")}>{content.backToPlan}</Link></div></div>}
    {result && <div className={styles.result}><p className={styles.label}>{result.reviewRequired ? content.reviewPending : content.score}</p><h2><span className={styles.score}>{result.score} / {result.maxScore}</span></h2><p>{content.correct} {result.correct} · {content.answered} {result.answered}</p><p>{result.reviewRequired ? content.reviewPendingBody : content.evidence}</p><div className={styles.sessionActions}><Link className={styles.primary} href="/plan">{content.backToPlan}<ArrowRight size={17} /></Link></div></div>}
  </section>;
}
