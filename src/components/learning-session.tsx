"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, BookmarkSimple, CheckCircle, CircleNotch, Lightbulb, LockKey, PaperPlaneTilt, Question, Target, WarningCircle } from "@phosphor-icons/react";
import type { LearningAttempt, LearningResult, LearningSession } from "@/lib/learning-contract";
import { learningContent as content } from "@/lib/learning-content.zh-SG";
import styles from "./learning-session.module.css";

function idempotencyKey(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefix}-${Date.now()}`;
}

function answerValue(attempt: LearningAttempt): string {
  const value = attempt.response?.value;
  return value === undefined || value === null ? "" : String(value);
}

function normalizeAnswer(attempt: LearningAttempt, value: string) {
  return attempt.question.itemType === "numeric" ? { value: value.trim() === "" ? "" : Number(value) } : { value };
}

function subjectLabel(subject: string) {
  return content.subjectNames[subject as keyof typeof content.subjectNames] ?? subject;
}

function sessionLabel(sessionType: string) {
  if (sessionType === "practice") return content.practice;
  if (sessionType === "reassessment") return content.reassessment;
  return content.diagnostic;
}

function hintFor(attempt: LearningAttempt, level: number) {
  const node = attempt.question.nodeTitle ?? attempt.question.nodeKey;
  if (level >= 2) return node ? `把第一步关系写成等式，再检查单位和题目要求是否一致（${node}）。` : "把第一步关系写成等式，再检查单位和题目要求是否一致。";
  return node ? `先圈出题目中和“${node}”有关的已知条件，再写出第一步关系。` : "先说出题目给了什么、要找什么，再决定第一步。";
}

export function LearningSessionView({ initialSession }: Readonly<{ initialSession: LearningSession }>) {
  const [session, setSession] = useState(initialSession);
  const [position, setPosition] = useState(Math.min(Math.max(initialSession.currentPosition - 1, 0), Math.max(initialSession.attempts.length - 1, 0)));
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(initialSession.attempts.map((attempt) => [attempt.id, answerValue(attempt)])));
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [hintLevel, setHintLevel] = useState(0);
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
      if (!silent) { setError(content.emptyAnswer); setSaveState("error"); }
      return false;
    }
    setBusy("save");
    if (!silent) setError(null);
    setSaveState("saving");
    const responseValue = normalizeAnswer(target, nextValue);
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
      if (!silent) setError(content.serviceError);
      return false;
    } finally { setBusy(null); }
  }, [answers]);

  useEffect(() => {
    if (!attempt || !dirty[attempt.id] || !value.trim()) return;
    const timer = window.setTimeout(() => { void saveAttempt(attempt, true); }, 850);
    return () => window.clearTimeout(timer);
  }, [attempt, dirty, saveAttempt, value]);

  async function moveTo(nextPosition: number) {
    if (!attempt || nextPosition < 0 || nextPosition >= session.attempts.length || nextPosition === position) return;
    if (dirty[attempt.id] && !(await saveAttempt(attempt, true))) return;
    setHintLevel(0); setError(null); setPosition(nextPosition);
  }

  async function submit() {
    if (!attempt || busy) return;
    const missingPosition = session.attempts.findIndex((item) => !(answers[item.id] ?? "").trim());
    if (missingPosition >= 0) { setPosition(missingPosition); setError(content.emptyAnswer); return; }
    setError(null);
    try {
      for (const item of session.attempts) {
        if (dirty[item.id] || item.status !== "saved") {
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

  if (!attempt) return <section className={styles.empty} aria-label="学习会话"><WarningCircle size={25} /><h1>这组题目暂时不可用</h1><p>已保存的会话没有可继续的题目，请回到学习中心重新开始。</p><Link href="/learn">回到学习中心 <ArrowRight size={16} /></Link></section>;

  const updateAnswer = (nextValue: string) => { setAnswers((current) => ({ ...current, [attempt.id]: nextValue })); setDirty((current) => ({ ...current, [attempt.id]: true })); setSaveState("dirty"); };
  return <section className={styles.page} aria-label="学习会话">
    {error && <div className={styles.error} role="alert"><WarningCircle size={18} />{error}</div>}
    <header className={styles.sessionHeader}><Link className={styles.back} href="/learn" aria-label="保存并退出"><ArrowLeft size={23} /></Link><div className={styles.sessionTitle}><p>{subjectLabel(session.subject)} · {session.purpose}</p><strong>第 {attempt.position} 题 / {session.attempts.length}</strong><div className={styles.progressTrack} aria-label={`已完成 ${completedCount} 题`}><span style={{ width: `${Math.max(4, Math.round((attempt.position / session.attempts.length) * 100))}%` }} /></div></div><div className={styles.saveStatus}>{saveState === "saving" ? <CircleNotch size={18} className={styles.spinner} /> : <CheckCircle size={18} />}<span>{saveState === "saving" ? "正在保存" : saveState === "dirty" ? "等待保存" : saveState === "error" ? "保存失败" : "已自动保存"}</span></div><Link className={styles.exit} href="/learn">保存并退出 <ArrowRight size={17} /></Link></header>
    <div className={styles.layout}><main className={styles.questionColumn}><div className={styles.modePill}>{sessionLabel(session.sessionType)} · 可使用提示</div><h1>{attempt.question.stem}</h1><p className={styles.questionMeta}>{attempt.question.estimatedMinutes} 分钟 · {attempt.question.nodeTitle ?? "当前能力"} · {attempt.question.difficulty === "easy" ? "基础" : attempt.question.difficulty === "hard" ? "挑战" : "进阶"}</p><section className={styles.answerCard} aria-labelledby="answer-title"><div className={styles.answerHeading}><div><p className="eyebrow">YOUR ANSWER</p><h2 id="answer-title">你的答案</h2></div><span>{value.length} / 500</span></div>{attempt.question.itemType === "mcq" ? <div className={styles.options} aria-label={content.optionsLabel}>{attempt.question.options.map((option) => <label key={option.id} className={styles.option}><input type="radio" name={`attempt-${attempt.id}`} value={option.id} checked={value === option.id} onChange={(event) => updateAnswer(event.target.value)} /><span>{option.id}. {option.label}</span></label>)}</div> : attempt.question.itemType === "numeric" ? <input className={styles.numericInput} type="number" step="any" value={value} aria-label={content.numericLabel} placeholder={content.numericLabel} onChange={(event) => updateAnswer(event.target.value)} /> : <textarea className={styles.textInput} maxLength={500} value={value} aria-label="写下你的步骤" placeholder="写下你的步骤（可选）" onChange={(event) => updateAnswer(event.target.value)} />}</section><div className={styles.mobileContext}><Target size={20} /><strong>这道题为什么在这里？</strong><span>{attempt.question.nodeTitle ?? "补充当前能力证据"}</span></div><div className={styles.mobileHints}><HintPanel idSuffix="mobile" level={hintLevel} attempt={attempt} onUse={() => setHintLevel((current) => Math.min(current + 1, 2))} /></div></main><aside className={styles.sidebar}><section className={styles.contextCard}><Target size={24} weight="duotone" /><h2>这道题为什么在这里？</h2><strong>首要瓶颈：{attempt.question.nodeTitle ?? "当前能力"}</strong><p>本题证据：完成后会写回这一项能力，不会单独改变你的升学选择。</p></section><HintPanel idSuffix="desktop" level={hintLevel} attempt={attempt} onUse={() => setHintLevel((current) => Math.min(current + 1, 2))} /><section className={styles.recordCard}><h2><CheckCircle size={20} /> 会怎样记录？</h2><div><span>正确性</span><small>提交后更新</small></div><div><span>模型</span><small>提交后更新</small></div><div><span>提示使用级别</span><small>{hintLevel ? `已使用 ${hintLevel} 级` : "尚未使用"}</small></div><p>只有与本题相关的能力会更新。</p></section><details className={styles.helpCard}><summary><Question size={20} />需要技术帮助 <ArrowRight size={16} /></summary><p>如果题目或图片无法加载，请先保存文字答案，再回到学习中心稍后重试。</p></details></aside></div>
    <footer className={styles.actions}><button type="button" className={styles.secondaryAction} disabled={position === 0 || Boolean(busy)} onClick={() => void moveTo(position - 1)}><ArrowLeft size={18} />上一题</button><button type="button" className={`${styles.secondaryAction} ${marked[attempt.id] ? styles.marked : ""}`} onClick={() => setMarked((current) => ({ ...current, [attempt.id]: !current[attempt.id] }))}><BookmarkSimple size={18} weight={marked[attempt.id] ? "fill" : "regular"} />{marked[attempt.id] ? "已标记" : "标记检查"}</button><button type="button" className={styles.primaryAction} disabled={Boolean(busy)} onClick={() => void submit()}>{busy === "submit" ? <CircleNotch size={18} className={styles.spinner} /> : <PaperPlaneTilt size={18} />}{busy === "submit" ? "正在提交" : "提交答案"}</button><button type="button" className={styles.nextAction} disabled={position >= session.attempts.length - 1 || Boolean(busy)} onClick={() => void moveTo(position + 1)}>下一题<ArrowRight size={18} /></button></footer>
    {result && <section className={styles.result} aria-live="polite"><CheckCircle size={28} weight="duotone" /><div><p className="eyebrow">本次结果</p><h2>{result.score} / {result.maxScore}</h2><p>已作答 {result.answered} 题，答对 {result.correct} 题。{result.reviewRequired ? "部分结果正在复核，暂不更新掌握度。" : "结果已写入当前规划的学习证据。"}</p></div><Link href={`/learn/session/${encodeURIComponent(session.id)}/feedback`}>查看批改反馈 <ArrowRight size={16} /></Link></section>}
  </section>;
}

function HintPanel({ idSuffix, level, attempt, onUse }: Readonly<{ idSuffix: string; level: number; attempt: LearningAttempt; onUse: () => void }>) {
  return <section className={styles.hintCard} aria-labelledby={`hint-title-${idSuffix}`}><div className={styles.hintHeading}><h2 id={`hint-title-${idSuffix}`}><Lightbulb size={22} weight="duotone" />提示阶梯</h2><span>{level ? `${level} 级已使用` : "可使用"}</span></div><button type="button" className={level >= 1 ? styles.hintUsed : styles.hintOpen} onClick={onUse}><CheckCircle size={17} />1 级提示 <small>{level >= 1 ? "（已使用）" : "（可使用）"}</small><ArrowRight size={16} /></button>{level >= 1 && <p className={styles.hintText}>{hintFor(attempt, level)}</p>}<button type="button" className={styles.hintLocked} disabled={level < 1 || level >= 2} onClick={onUse}><LockKey size={17} />2 级提示 <small>{level >= 2 ? "（已使用）" : "（使用后解锁）"}</small><ArrowRight size={16} /></button><button type="button" className={styles.hintLocked} disabled><LockKey size={17} />3 级提示 <small>（尝试后解锁）</small><LockKey size={14} /></button></section>;
}
