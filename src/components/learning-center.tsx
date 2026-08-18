"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BookOpen, CalendarBlank, ChartLineUp, CheckCircle, CircleNotch, Clock, Flag, Info, ListBullets, Notebook, Play, Sparkle, WarningCircle } from "@phosphor-icons/react";
import type { LearningAttempt, LearningHome, LearningResult, LearningSession, LearningSubject } from "@/lib/learning-contract";
import { learningContent as content } from "@/lib/learning-content.zh-SG";
import styles from "./learning-center.module.css";

function key(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefix}-${Date.now()}`;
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

function sessionLabel(sessionType: string) {
  if (sessionType === "practice") return content.practice;
  if (sessionType === "reassessment") return content.reassessment;
  return content.diagnostic;
}

function trendDate(value: string) {
  return value.length >= 10 ? value.slice(5).replace("-", "/") : value;
}

function reviewCompletedLabel(dueAt: string, completedAt: string) {
  return completedAt < dueAt ? content.reviewCompletedEarly : content.reviewCompleted;
}

function subjectName(subject: LearningSubject) {
  return content.subjectNames[subject as keyof typeof content.subjectNames] ?? subject;
}

const weekLabels = ["一", "二", "三", "四", "五", "六", "日"];

export function LearningCenter({ studentId, initialHome }: Readonly<{ studentId: string; initialHome: LearningHome }>) {
  const [home, setHome] = useState(initialHome);
  const [subject, setSubject] = useState<LearningSubject>(initialHome.availableSubjects.some((item) => item.subject === "mathematics") ? "mathematics" : initialHome.availableSubjects[0]?.subject ?? "mathematics");
  const [session, setSession] = useState<LearningSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<LearningResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startSession(requestedType?: "diagnostic" | "practice") {
    if (busy) return;
    setBusy("start"); setError(null); setResult(null);
    const task = subject === "mathematics" ? home.recommendedTask : undefined;
    const practice = subject === "mathematics" ? home.recommendedPractice : undefined;
    const taskType = task?.taskType;
    const sessionType = requestedType ?? (taskType === "reassessment" ? "reassessment" : taskType === "practice" || taskType === "review" ? "practice" : "diagnostic");
    const taskNodeKey = task?.metadata?.nodeKey;
    const nodeKey = requestedType === "practice" ? practice?.nodeKey : typeof taskNodeKey === "string" ? taskNodeKey : undefined;
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/learning`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key("learning-session") },
        body: JSON.stringify({ subject, sessionType, taskId: task?.id, knowledgeNodeKey: nodeKey, limit: sessionType === "diagnostic" ? 3 : 1 }),
      });
      const payload = await response.json() as { data?: LearningSession; error?: { code?: string } };
      if (!response.ok || !payload.data) { setError(payload.error?.code === "LEARNING_GOAL_REQUIRED" ? content.goalRequired : payload.error?.code === "LEARNING_SUBJECT_NOT_READY" ? content.subjectNotReady : content.serviceError); return; }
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
      setHome((current) => current.recommendedTask && subject === "mathematics" ? { ...current, recommendedTask: { ...current.recommendedTask, status: "completed" } } : current);
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  const task = subject === "mathematics" ? home.recommendedTask : undefined;
  const practice = subject === "mathematics" ? home.recommendedPractice : undefined;
  const availableSubjects = home.availableSubjects.filter((item) => item.subject === "mathematics" || item.subject === "english" || item.subject === "science");
  const recentFeedback: Array<{ nodeKey: string; nodeTitle: string; completedAt: string; daysOverdue: number }> = [];
  const pendingReviewCount = home.analytics?.summary.dueReviews ?? home.reviewDueCount;

  return <section className={styles.center} aria-label={content.eyebrow}>
    {error && <div role="alert" className={styles.error}><WarningCircle size={18} />{error}</div>}
    {!session && <>
      <section className={styles.recommendation} aria-labelledby="learning-recommendation-title">
        <div className={styles.recommendationIcon}><Flag size={30} weight="duotone" /></div>
        <div className={styles.recommendationCopy}><p className={styles.label}>{task ? content.recommended : content.diagnostic}</p><h2 id="learning-recommendation-title">{task ? task.title : "先做一组数学诊断"}</h2><p>{task?.description ?? content.noTask}</p><div className={styles.recommendationMeta}><span>{task ? `${task.estimatedMinutes} ${content.minutes}` : `3 ${content.question} · 10 ${content.minutes}`}</span>{task && <span>{task.status === "in_progress" ? "已保存进度" : "从当前证据开始"}</span>}</div></div>
        <button type="button" className={styles.primary} disabled={Boolean(busy)} onClick={() => startSession()}>{busy === "start" ? <CircleNotch size={18} className={styles.spinner} /> : <Play size={18} weight="fill" />}{busy === "start" ? content.starting : task ? content.startRecommended : content.startDiagnostic}</button>
      </section>

      <div className={styles.dashboardGrid}>
        <div className={styles.mainColumn}>
          <section className={styles.panel} aria-labelledby="learning-entry-title"><div className={styles.panelHeading}><div><p className="eyebrow">LEARNING ENTRY</p><h2 id="learning-entry-title">学习入口</h2></div><BookOpen size={23} weight="duotone" /></div><div className={styles.entryList}><button type="button" onClick={() => startSession("diagnostic")} disabled={Boolean(busy)}><span className={styles.entryIcon}><Flag size={22} /></span><strong>诊断</strong><span>找到当前薄弱点</span><small>20–25 分钟</small><ArrowRight size={17} /></button><button type="button" aria-label={content.startPractice} onClick={() => startSession("practice")} disabled={Boolean(busy || !practice)}><span className={styles.entryIcon}><CalendarBlank size={22} /></span><strong>每日练习</strong><span>{practice?.nodeTitle ?? "今天一个重点"}</span><small>15–20 分钟</small><ArrowRight size={17} /></button><Link href="#review-queue"><span className={styles.entryIcon}><Notebook size={22} /></span><strong>错题复习</strong><span>{pendingReviewCount ? `${pendingReviewCount} 道到期` : "完成练习后自动生成"}</span><small>10 分钟</small><ArrowRight size={17} /></Link><Link href="/plan"><span className={styles.entryIcon}><ChartLineUp size={22} /></span><strong>阶段测评</strong><span>把证据接回升学规划</span><small>查看规划</small><ArrowRight size={17} /></Link></div></section>
          <section className={styles.panel} aria-labelledby="subject-mastery-title"><div className={styles.subjectTabs} role="tablist" aria-label={content.subjectLabel}>{availableSubjects.map((item) => <button type="button" role="tab" aria-selected={subject === item.subject} className={subject === item.subject ? styles.subjectActive : ""} onClick={() => setSubject(item.subject)} key={`${item.subject}-${item.syllabusVersion}`}>{subjectName(item.subject)}</button>)}</div><div className={styles.panelHeading}><div><p className="eyebrow">SUBJECT & SKILLS</p><h2 id="subject-mastery-title">科目与能力</h2></div><span className={styles.evidenceHint}>{home.mastery.length} 个知识点</span></div>{home.mastery.length > 0 ? <div className={styles.skillList}>{home.mastery.slice(0, 6).map((item) => <div className={styles.skillRow} key={item.nodeKey}><span className={styles.skillChevron}>⌄</span><strong>{item.nodeTitle}</strong><span className={masteryClass(item.state, styles)}>{content.masteryStates[item.state as keyof typeof content.masteryStates] ?? item.state}</span><small>{item.confirmedCount} {content.evidenceCount}</small></div>)}</div> : <p className={styles.emptyCopy}>完成第一组练习后，这里会按知识点显示证据，而不是只给一个总分。</p>}</section>
          <section className={styles.panel} aria-labelledby="recent-feedback-title"><div className={styles.panelHeading}><div><p className="eyebrow">RECENT FEEDBACK</p><h2 id="recent-feedback-title">最近反馈</h2></div><Info size={21} weight="duotone" /></div>{recentFeedback.length > 0 ? <div className={styles.feedbackList}>{recentFeedback.map((item) => <Link href="#review-queue" key={`${item.nodeKey}-${item.completedAt}`}><span className={styles.feedbackDate}>{trendDate(item.completedAt)}</span><strong>{item.nodeTitle}</strong><small>{content.reviewCompleted}</small><ArrowRight size={15} /></Link>)}</div> : <p className={styles.emptyCopy}>完成第一组练习后，这里会出现最近一次反馈和下一步练习。</p>}</section>
        </div>
        <aside className={styles.sideColumn}>
          <section className={styles.panel} aria-labelledby="goal-link-title"><div className={styles.panelHeading}><div><p className="eyebrow">PLAN CONNECTION</p><h2 id="goal-link-title">与目标的连接</h2></div><Flag size={22} weight="duotone" /></div><p className={styles.goalTitle}>当前升学目标</p><strong className={styles.goalValue}>{task ? task.title : "尚未建立学习目标"}</strong><p className={styles.goalBody}>学习证据达到要求后，系统才会触发计划复盘；不会默默改变学校选择。</p><Link className={styles.textLink} href="/plan">查看我的规划 <ArrowRight size={15} /></Link></section>
          <section className={styles.panel} aria-labelledby="weekly-plan-title"><div className={styles.panelHeading}><div><p className="eyebrow">THIS WEEK</p><h2 id="weekly-plan-title">本周学习安排</h2></div><CalendarBlank size={22} weight="duotone" /></div><div className={styles.weekSummary}><strong>{home.analytics?.summary.plannedMinutes ?? 0} 分钟</strong><span>已记录的计划时间</span></div><div className={styles.weekRow}>{weekLabels.map((label, index) => <div className={index === 0 ? styles.weekDayActive : styles.weekDay} key={label}><strong>周{label}</strong><span>{home.analytics ? "待安排" : "—"}</span></div>)}</div><p className={styles.scheduleNote}>完成诊断后，系统会根据目标和复习到期日生成下一组任务。</p></section>
          <section className={styles.panel} id="review-queue" aria-labelledby="pending-title"><div className={styles.panelHeading}><div><p className="eyebrow">NEXT ACTIONS</p><h2 id="pending-title">待处理</h2></div><Sparkle size={22} weight="duotone" /></div><div className={styles.pendingList}><Link href="#review-queue"><span><Sparkle size={17} />{home.analytics?.summary.scheduledReviews ?? 0} 条 AI 批改建议</span><ArrowRight size={15} /></Link><Link href="#review-queue"><span><Notebook size={17} />{pendingReviewCount} 道错题到期</span><ArrowRight size={15} /></Link><Link href="/plan"><span><CheckCircle size={17} />周日家庭回顾</span><ArrowRight size={15} /></Link></div></section>
          <section className={styles.uploadCard}><div><p className="eyebrow">PRIVATE PRACTICE</p><h2>上传自己的试卷</h2><p>拍照或上传纸质试卷，获得针对性分析与建议。</p></div><span>仅家庭私有</span></section>
        </aside>
      </div>

      {home.analytics && <section className={styles.analytics} aria-label={content.analytics}><div className={styles.analyticsHeading}><div><h2>{content.analytics}</h2><p>{content.analyticsWindow} · {home.analytics.summary.ratio === undefined ? content.insufficientEvidence : `${Math.round(home.analytics.summary.ratio * 100)}% ${content.evidenceTrend}`}</p></div><span>{home.analytics.summary.dueReviews} {content.reviewDue}</span></div><div className={styles.analyticsSummary}><article><strong>{home.analytics.summary.activeDays}</strong><span>{content.activeDays}</span></article><article><strong>{home.analytics.summary.completedSessions}</strong><span>{content.completedSessions}</span></article><article><strong>{home.analytics.summary.confirmedAttempts}</strong><span>{content.confirmedAttempts}</span></article><article><strong>{home.analytics.summary.plannedMinutes}</strong><span>{content.plannedMinutes}</span></article></div><div className={styles.reviewStats}><span>{content.startedReviews} <strong>{home.analytics.summary.startedReviews}</strong></span><span>{content.completedReviews} <strong>{home.analytics.summary.completedReviews}</strong></span><span>{content.completedOnTime} <strong>{home.analytics.summary.completedOnTime}</strong></span></div><div className={styles.trend}><h3>{content.learningTrend}</h3>{home.analytics.trend.length === 0 ? <p className={styles.analyticsEmpty}>{content.noTrend}</p> : <div className={styles.trendList}>{home.analytics.trend.map((point) => { const maxSessions = Math.max(...home.analytics!.trend.map((item) => item.sessions), 1); return <div key={point.date} className={styles.trendRow}><time dateTime={point.date}>{trendDate(point.date)}</time><div className={styles.trendBar} aria-label={`${point.date}: ${point.sessions} ${content.completedSessions}`}><span style={{ width: `${Math.max(8, Math.round((point.sessions / maxSessions) * 100))}%` }} /></div><small>{point.confirmed} {content.evidenceTrend}</small></div>; })}</div>}</div>{home.analytics.reviews.length > 0 && <div className={styles.reviewQueue}><h3>{content.reviewQueue}</h3><ul>{home.analytics.reviews.slice(0, 4).map((review) => <li key={review.nodeKey}><div><strong>{review.nodeTitle}</strong><span>{review.reason}</span></div><small>{review.daysOverdue > 0 ? `${content.daysOverdue} ${review.daysOverdue}` : review.status === "due" ? content.dueToday : content.queuedReview}</small></li>)}</ul></div>}{home.analytics.history.length > 0 && <div className={styles.reviewQueue}><h3>{content.reviewHistory}</h3><ul>{home.analytics.history.slice(0, 4).map((review) => <li key={`${review.nodeKey}-${review.completedAt}`}><div><strong>{review.nodeTitle}</strong><span>{review.daysOverdue > 0 ? `${content.daysOverdue} ${review.daysOverdue}` : reviewCompletedLabel(review.dueAt, review.completedAt)}</span></div><small>{content.reviewCompleted}</small></li>)}</ul></div>}</section>}
      {home.sessions.length > 0 && <section className={styles.sessions}><div className={styles.panelHeading}><div><p className="eyebrow">SAVED SESSIONS</p><h2>{content.activeSession}</h2></div><ListBullets size={21} /></div><ul className={styles.sessionList}>{home.sessions.slice(0, 4).map((item) => <li key={item.id}><div><strong>{sessionLabel(item.sessionType)}</strong><span>{item.status} · {subjectName(item.subject)}</span></div>{item.status === "in_progress" && <Link href={`/learn/session/${encodeURIComponent(item.id)}`}>{content.resume}<ArrowRight size={15} /></Link>}</li>)}</ul></section>}
      <div className={styles.aiBar}><span><Sparkle size={22} /></span><input aria-label="向 AI 提问" placeholder="告诉我今天哪里最难，我会先给提示而不是直接答案…" /><button type="button" disabled aria-label="发送问题"><ArrowRight size={18} /></button><Link href="/plan">开始诊断 <Flag size={16} /></Link><Link href="#review-queue">复习错题 <Notebook size={16} /></Link><Link href="/plan">调整今日时长 <Clock size={16} /></Link></div>
    </>}
    {session && !result && <div className={styles.session}><div className={styles.sessionHeading}><div><p className={styles.label}>{sessionLabel(session.sessionType)}</p><h2>{session.purpose}</h2><p>{session.plannedMinutes} {content.minutes}</p></div><span className={styles.progress}>{session.attempts.length} {content.questionOf} {session.attempts.length}</span></div><ol className={styles.questions}>{session.attempts.map((attempt) => <li key={attempt.id} className={styles.question}><span className={styles.questionNumber}>{content.question}{attempt.position}</span><h3>{attempt.question.stem}</h3>{attempt.question.itemType === "mcq" ? <div className={styles.options} aria-label={content.optionsLabel}>{attempt.question.options.map((option) => <label key={option.id} className={styles.option}><input type="radio" name={`attempt-${attempt.id}`} value={option.id} checked={answers[attempt.id] === option.id} onChange={(event) => setAnswers((current) => ({ ...current, [attempt.id]: event.target.value }))} />{option.id}. {option.label}</label>)}</div> : <input className={styles.numberInput} type="number" step="any" value={answers[attempt.id] ?? ""} aria-label={content.numericLabel} placeholder={content.numericLabel} onChange={(event) => setAnswers((current) => ({ ...current, [attempt.id]: event.target.value }))} />}<div className={styles.questionFooter}><small>{attempt.question.estimatedMinutes} {content.minutes} · {attempt.question.nodeTitle}</small><button type="button" className={styles.saveButton} disabled={busy === `save:${attempt.id}` || busy === "submit"} onClick={() => saveAttempt(attempt)}>{busy === `save:${attempt.id}` ? <CircleNotch size={14} className={styles.spinner} /> : <CheckCircle size={15} />}{content.save}</button></div></li>)}</ol><div className={styles.sessionActions}><button type="button" className={styles.primary} disabled={busy === "submit"} onClick={submit}>{busy === "submit" ? <CircleNotch size={18} className={styles.spinner} /> : <ArrowRight size={18} />}{busy === "submit" ? content.submitting : content.submit}</button><Link className={styles.secondary} href="/plan">{content.backToPlan}</Link></div></div>}
    {result && <div className={styles.result}><p className={styles.label}>{result.reviewRequired ? content.reviewPending : content.score}</p><h2><span className={styles.score}>{result.score} / {result.maxScore}</span></h2><p>{content.correct} {result.correct} · {content.answered} {result.answered}</p><p>{result.reviewRequired ? content.reviewPendingBody : content.evidence}</p><div className={styles.sessionActions}><Link className={styles.primary} href="/plan">{content.backToPlan}<ArrowRight size={17} /></Link></div></div>}
  </section>;
}
