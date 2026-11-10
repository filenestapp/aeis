"use client";

import Link from "next/link";
import { getLearningToolsContent } from "@/lib/learning-tools-content";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, BookmarkSimple, CheckCircle, CircleNotch, Lightbulb, LockKey, PaperPlaneTilt, Question, Target, WarningCircle } from "@phosphor-icons/react";
import type { LearningAttempt, LearningResult, LearningSession } from "@/lib/learning-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getLearningContent, type LearningContent } from "@/lib/learning-content";
import { localizedPath } from "@/lib/locale";
import { useLocale } from "./locale-provider";
import styles from "./learning-session.module.css";

function idempotencyKey(prefix: string) {
  return createIdempotencyKey(prefix);
}

function answerValue(attempt: LearningAttempt): string {
  const value = attempt.response?.value;
  return value === undefined || value === null ? "" : String(value);
}

function normalizeAnswer(attempt: LearningAttempt, value: string) {
  return attempt.question.itemType === "numeric" ? { value: value.trim() === "" ? "" : Number(value) } : { value };
}

function subjectLabel(subject: string, content: LearningContent) {
  return content.subjectNames[subject as keyof typeof content.subjectNames] ?? subject;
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

function hintFor(attempt: LearningAttempt, level: number, content: LearningContent) {
  const node = attempt.question.nodeTitle ?? attempt.question.nodeKey;
  if (level >= 2) return node ? `${content.hintSecondStep} (${node}).` : content.hintSecondStep;
  return node ? `${content.hintFirstStep} “${node}”.` : content.hintFirstStep;
}

export function LearningSessionView({ initialSession }: Readonly<{ initialSession: LearningSession }>) {
  const locale = useLocale();
  const content = getLearningContent(locale);
  const toolsCopy = getLearningToolsContent(locale);
  const timed = initialSession.sessionType === "whole_paper";
  const independent = initialSession.sessionType !== "practice";
  const [now, setNow] = useState(() => Date.now());
  const deadline = Date.parse(initialSession.startedAt ?? initialSession.createdAt) + initialSession.plannedMinutes * 60000;
  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const expired = timed && secondsLeft === 0;
  useEffect(() => { if (!timed) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [timed]);
  const [session, setSession] = useState(initialSession);
  const [position, setPosition] = useState(Math.min(Math.max(initialSession.currentPosition - 1, 0), Math.max(initialSession.attempts.length - 1, 0)));
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(initialSession.attempts.map((attempt) => [attempt.id, answerValue(attempt)])));
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [hintLevels, setHintLevels] = useState<Record<string, number>>(() => Object.fromEntries(initialSession.attempts.map(item => [item.id, item.response?.hintsUsed ?? 0])));
  const hintLevel = hintLevels[session.attempts[position]?.id] ?? 0;
  const useHint = () => { const id = session.attempts[position].id; setHintLevels(current => ({ ...current, [id]: Math.min((current[id] ?? 0) + 1, 2) })); setDirty(current => ({ ...current, [id]: true })); };
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LearningResult | null>(null);
  const attempt = session.attempts[position];
  const value = attempt ? answers[attempt.id] ?? "" : "";
  const completedCount = useMemo(() => Object.values(answers).filter((item) => item.trim().length > 0).length, [answers]);

  const saveAttempt = useCallback(async (target: LearningAttempt, silent = false) => {
    const nextValue = answers[target.id] ?? "";
    if (!nextValue.trim()) {
      if (!silent) { setError(getLearningContent(locale).emptyAnswer); setSaveState("error"); }
      return false;
    }
    setBusy("save");
    if (!silent) setError(null);
    setSaveState("saving");
    const responseValue = {...normalizeAnswer(target, nextValue), hintsUsed: hintLevels[target.id] ?? 0};
    try {
      const response = await fetch(`/api/learning/attempts/${encodeURIComponent(target.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey("learning-answer") }, body: JSON.stringify({ response: responseValue }),
      });
      if (!response.ok) throw new Error("save failed");
      setSession((current) => ({ ...current, currentPosition: target.position, updatedAt: new Date().toISOString(), attempts: current.attempts.map((item) => item.id === target.id ? { ...item, status: "saved", response: responseValue } : item) }));
      setDirty((current) => ({ ...current, [target.id]: false }));
      setSaveState("saved");
      return true;
    } catch {
      setSaveState("error");
      if (!silent) setError(getLearningContent(locale).serviceError);
      return false;
    } finally { setBusy(null); }
  }, [answers, locale, hintLevels]);

  useEffect(() => {
    if (!attempt || expired || session.status === "graded" || !dirty[attempt.id] || !value.trim()) return;
    const timer = window.setTimeout(() => { void saveAttempt(attempt, true); }, 850);
    return () => window.clearTimeout(timer);
  }, [attempt, dirty, saveAttempt, value, expired, session.status]);

  async function moveTo(nextPosition: number) {
    if (!attempt || nextPosition < 0 || nextPosition >= session.attempts.length || nextPosition === position) return;
    if (!expired && dirty[attempt.id] && !(await saveAttempt(attempt, true))) return;
    setError(null); setPosition(nextPosition);
  }

  async function submit() {
    if (!attempt || busy || session.status === "graded") return;
    const missingPosition = session.attempts.findIndex((item) => !(answers[item.id] ?? "").trim());
    if (!timed && missingPosition >= 0) { setPosition(missingPosition); setError(content.emptyAnswer); return; }
    setError(null);
    try {
      for (const item of session.attempts) {
        if (!expired && (answers[item.id] ?? "").trim() && (dirty[item.id] || item.status !== "saved")) {
          const saved = await saveAttempt(item, true);
          if (!saved) throw new Error("save failed");
        }
      }
      setBusy("submit");
      const response = await fetch(`/api/learning/sessions/${encodeURIComponent(session.id)}/submit`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey("learning-submit") }, body: "{}" });
      const payload = await response.json() as { data?: LearningResult };
      if (!response.ok || !payload.data) throw new Error("submit failed");
      setResult(payload.data); setSession((current) => ({ ...current, status: "graded" }));
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  if (!attempt) return <section className={styles.empty} aria-label={content.sessionAria}><WarningCircle size={25} /><h1>{content.sessionUnavailableTitle}</h1><p>{content.sessionUnavailableBody}</p><Link href={localizedPath(locale, "/learn")}>{content.backToLearning} <ArrowRight size={16} /></Link></section>;

  const updateAnswer = (nextValue: string) => { if (expired || session.status === "graded") return; setAnswers((current) => ({ ...current, [attempt.id]: nextValue })); setDirty((current) => ({ ...current, [attempt.id]: true })); setSaveState("dirty"); };
  return <section className={styles.page} aria-label={content.sessionAria}>
    {timed && <p role="timer">{toolsCopy.remaining}: {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2,"0")}</p>}
    {expired && <p role="status">{toolsCopy.timeUp}</p>}
    {error && <div className={styles.error} role="alert"><WarningCircle size={18} />{error}</div>}
    <header className={styles.sessionHeader}><Link className={styles.back} href={localizedPath(locale, "/learn")} aria-label={content.saveAndExit}><ArrowLeft size={23} /></Link><div className={styles.sessionTitle}><p>{subjectLabel(session.subject, content)} · {sessionPurpose(session, content)}</p><strong>{content.question} {attempt.position} / {session.attempts.length}</strong><div className={styles.progressTrack} aria-label={`${completedCount} ${content.question} completed`}><span style={{ width: `${Math.max(4, Math.round((attempt.position / session.attempts.length) * 100))}%` }} /></div></div><div className={styles.saveStatus}>{saveState === "saving" ? <CircleNotch size={18} className={styles.spinner} /> : <CheckCircle size={18} />}<span>{saveState === "saving" ? content.autoSaving : saveState === "dirty" ? content.waitingToSave : saveState === "error" ? content.saveFailed : content.autoSaved}</span></div><Link className={styles.exit} href={localizedPath(locale, "/learn")}>{content.saveAndExit} <ArrowRight size={17} /></Link></header>
    <div className={styles.layout}><main className={styles.questionColumn}><div className={styles.modePill}>{sessionLabel(session.sessionType, content)} · {independent ? toolsCopy.independent : content.modeWithHints}</div><h1>{attempt.question.stem}</h1><p className={styles.questionMeta}>{attempt.question.estimatedMinutes} {content.minutes} · {attempt.question.nodeTitle ?? content.currentAbility} · {attempt.question.difficulty === "easy" ? content.difficultyEasy : attempt.question.difficulty === "hard" ? content.difficultyHard : content.difficultyMedium}</p><section className={styles.answerCard} aria-labelledby="answer-title"><div className={styles.answerHeading}><div><p className="eyebrow">{content.answerEyebrow}</p><h2 id="answer-title">{content.answerLabel}</h2></div><span>{value.length} / 500</span></div>{attempt.question.itemType === "mcq" ? <div className={styles.options} aria-label={content.optionsLabel}>{attempt.question.options.map((option) => <label key={option.id} className={styles.option}><input type="radio" name={`attempt-${attempt.id}`} value={option.id} checked={value === option.id} disabled={expired || session.status === "graded"} onChange={(event) => updateAnswer(event.target.value)} /><span>{option.id}. {option.label}</span></label>)}</div> : attempt.question.itemType === "numeric" ? <input className={styles.numericInput} type="number" step="any" value={value} aria-label={content.numericLabel} placeholder={content.numericLabel} disabled={expired || session.status === "graded"} onChange={(event) => updateAnswer(event.target.value)} /> : <textarea className={styles.textInput} maxLength={500} value={value} aria-label={content.answerStepsLabel} placeholder={content.answerStepsPlaceholder} disabled={expired || session.status === "graded"} onChange={(event) => updateAnswer(event.target.value)} />}</section><div className={styles.mobileContext}><Target size={20} /><strong>{content.contextWhyTitle}</strong><span>{attempt.question.nodeTitle ?? content.supportingEvidence}</span></div><div className={styles.mobileHints}>{!independent && <HintPanel idSuffix="mobile" level={hintLevel} attempt={attempt} onUse={useHint} content={content} />}</div></main><aside className={styles.sidebar}><section className={styles.contextCard}><Target size={24} weight="duotone" /><h2>{content.contextWhyTitle}</h2><strong>{content.primaryBottleneck}: {attempt.question.nodeTitle ?? content.currentAbility}</strong><p>{content.contextWhyBody}</p></section>{!independent && <HintPanel idSuffix="desktop" level={hintLevel} attempt={attempt} onUse={useHint} content={content} />}<section className={styles.recordCard}><h2><CheckCircle size={20} /> {content.recordTitle}</h2><div><span>{content.correctnessLabel}</span><small>{content.updatedAfterSubmit}</small></div><div><span>{content.modelLabel}</span><small>{content.updatedAfterSubmit}</small></div><div><span>{content.hintUsageLabel}</span><small>{hintLevel ? `${hintLevel} ${content.hintUsedSuffix}` : content.notUsed}</small></div><p>{content.onlyRelatedSkill}</p></section><details className={styles.helpCard}><summary><Question size={20} />{content.technicalHelp} <ArrowRight size={16} /></summary><p>{content.technicalHelpBody}</p></details></aside></div>
    <footer className={styles.actions}><button type="button" className={styles.secondaryAction} disabled={position === 0 || Boolean(busy)} onClick={() => void moveTo(position - 1)}><ArrowLeft size={18} />{content.previousQuestion}</button><button type="button" className={`${styles.secondaryAction} ${marked[attempt.id] ? styles.marked : ""}`} onClick={() => setMarked((current) => ({ ...current, [attempt.id]: !current[attempt.id] }))}><BookmarkSimple size={18} weight={marked[attempt.id] ? "fill" : "regular"} />{marked[attempt.id] ? content.markedForReview : content.markForReview}</button><button type="button" className={styles.primaryAction} disabled={Boolean(busy) || session.status === "graded"} onClick={() => void submit()}>{busy === "submit" ? <CircleNotch size={18} className={styles.spinner} /> : <PaperPlaneTilt size={18} />}{busy === "submit" ? content.submitting : content.submitAnswer}</button><button type="button" className={styles.nextAction} disabled={position >= session.attempts.length - 1 || Boolean(busy)} onClick={() => void moveTo(position + 1)}>{content.nextQuestion}<ArrowRight size={18} /></button></footer>
    {result && <section className={styles.result} aria-live="polite"><CheckCircle size={28} weight="duotone" /><div><p className="eyebrow">{content.resultLabel}</p><h2>{result.score} / {result.maxScore}</h2><p>{content.answered} {result.answered}, {content.correct} {result.correct}. {result.reviewRequired ? content.resultPending : content.resultSaved}</p></div><Link href={localizedPath(locale, `/learn/session/${encodeURIComponent(session.id)}/feedback`)}>{content.viewFeedback} <ArrowRight size={16} /></Link></section>}
  </section>;
}

function HintPanel({ idSuffix, level, attempt, onUse, content }: Readonly<{ idSuffix: string; level: number; attempt: LearningAttempt; onUse: () => void; content: LearningContent }>) {
  return <section className={styles.hintCard} aria-labelledby={`hint-title-${idSuffix}`}><div className={styles.hintHeading}><h2 id={`hint-title-${idSuffix}`}><Lightbulb size={22} weight="duotone" />{content.hintLadder}</h2><span>{level ? `${level} ${content.hintUsedSuffix}` : content.hintAvailable}</span></div><button type="button" className={level >= 1 ? styles.hintUsed : styles.hintOpen} onClick={onUse}><CheckCircle size={17} />1 {content.levelHint} <small>{level >= 1 ? content.usedParenthetical : content.availableParenthetical}</small><ArrowRight size={16} /></button>{level >= 1 && <p className={styles.hintText}>{hintFor(attempt, level, content)}</p>}<button type="button" className={styles.hintLocked} disabled={level < 1 || level >= 2} onClick={onUse}><LockKey size={17} />2 {content.levelHint} <small>{level >= 2 ? content.usedParenthetical : content.unlockParenthetical}</small><ArrowRight size={16} /></button><button type="button" className={styles.hintLocked} disabled><LockKey size={17} />3 {content.levelHint} <small>{content.attemptParenthetical}</small><LockKey size={14} /></button></section>;
}
