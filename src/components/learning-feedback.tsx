"use client";

import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle, CircleNotch, Info, PaperPlaneTilt, PencilSimple, Question, ShieldCheck, Sparkle, Target, WarningCircle } from "@phosphor-icons/react";
import type { LearningFeedback, LearningFeedbackCriterion, LearningFeedbackItem } from "@/lib/learning-contract";
import styles from "./learning-feedback.module.css";

function requestKey(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefix}-${Date.now()}`;
}

function subjectLabel(subject: string) {
  if (subject === "mathematics") return "数学";
  if (subject === "english") return "英语";
  if (subject === "science") return "科学";
  return subject;
}

function purposeLabel(purpose: string) {
  const labels: Record<string, string> = {
    "Use a rubric review to confirm the quality of a written response.": "用评分标准确认书面作答质量",
    "Confirm subject-level evidence before changing the education plan.": "在调整升学规划前确认学科证据",
    "Target the next skill that needs deliberate practice.": "针对下一项需要刻意练习的能力",
    "Check whether the targeted skill is ready to re-enter the learning plan.": "确认目标能力是否可以回到学习计划",
  };
  return labels[purpose] ?? purpose;
}

function criterionTone(criterion: LearningFeedbackCriterion) {
  if (criterion.status === "met" || criterion.score >= criterion.maxScore) return styles.criterionGood;
  if (criterion.status === "partial" || criterion.score > 0) return styles.criterionPartial;
  return styles.criterionNeedsWork;
}

function criterionLabel(criterion: LearningFeedbackCriterion) {
  if (criterion.status === "met" || criterion.score >= criterion.maxScore) return "已达成";
  if (criterion.status === "partial" || criterion.score > 0) return "部分达成";
  return "需要修正";
}

function confidenceLabel(item: LearningFeedbackItem) {
  if (item.reviewRequired || item.confidence < 0.7) return "等待复核";
  if (item.confidence >= 0.9) return "高置信度";
  return "建议确认";
}

function responseText(item: LearningFeedbackItem) {
  const value = item.response?.value;
  return value === undefined || value === null || String(value).trim() === "" ? "未作答" : String(value);
}

export function LearningFeedbackView({ initialFeedback }: Readonly<{ initialFeedback: LearningFeedback }>) {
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
  const goodCriteria = item?.criteria.filter((criterion) => criterion.status === "met" || criterion.score >= criterion.maxScore) ?? [];
  const needsWorkCriteria = item?.criteria.filter((criterion) => criterion.status !== "met" && criterion.score < criterion.maxScore) ?? [];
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
      setAppealOpen(false); setAppealReason(""); setRequestedScore(""); setNotice("复核申请已提交，原评分会保留，结果将在复核完成后更新。");
    } catch { setNotice("暂时无法提交复核申请，请稍后再试。"); } finally { setBusy(false); }
  }

  if (!item) return <section className={styles.empty} aria-label="AI 批改反馈"><WarningCircle size={28} /><h1>暂时没有可查看的反馈</h1><p>这组学习会话还没有生成评分证据，或结果已经过期。</p><Link href="/learn">回到学习中心 <ArrowRight size={16} /></Link></section>;

  return <section className={styles.page} aria-label="AI 批改反馈">
    {notice && <div className={styles.notice} role="status"><Info size={18} />{notice}</div>}
    <header className={styles.header}><Link className={styles.back} href={`/learn/session/${encodeURIComponent(feedback.sessionId)}`} aria-label="返回练习"><ArrowLeft size={23} /></Link><div><p>{subjectLabel(feedback.subject)} · {purposeLabel(feedback.purpose)}</p><strong>第 {item.position} 题 / {feedback.items.length}</strong><div className={styles.progressTrack}><span style={{ width: `${Math.max(5, Math.round((item.position / feedback.items.length) * 100))}%` }} /></div></div><Link className={styles.returnLink} href="/learn">返回练习 <ArrowRight size={17} /></Link></header>
    <div className={styles.layout}><main className={styles.main}>
      <section className={styles.summary}><div className={styles.summaryIcon}><CheckCircle size={44} weight="duotone" /></div><div><p className="eyebrow">AI GRADING FEEDBACK</p><h1>{goodCriteria.length > 0 ? "关键判断正确，继续修正计算" : "这次作答需要再看一步"}</h1><div className={styles.scoreLine}><strong>{item.score} / {item.maxScore} 分</strong><span className={styles.totalScore}>本次 {summary.score} / {summary.maxScore} 分</span><span className={item.masteryEligible ? styles.badgeGood : styles.badgePending}>{item.masteryEligible ? "可计入学习证据" : "暂不计入掌握度"}</span><span className={item.confidence >= 0.9 && !item.reviewRequired ? styles.badgeGood : styles.badgePending}>{confidenceLabel(item)}</span></div></div></section>
      <div className={styles.insightGrid}><article className={styles.rightCard}><h2><CheckCircle size={20} />你做对了什么</h2><p>{goodCriteria.length > 0 ? goodCriteria.map((criterion) => criterion.evidence || criterion.criterion).join("；") : "这道题还没有可确认的正确步骤。"}</p></article><article className={styles.errorCard}><h2><WarningCircle size={20} />关键错因</h2><p>{item.feedback || (needsWorkCriteria.length > 0 ? needsWorkCriteria.map((criterion) => criterion.evidence || criterion.criterion).join("；") : "请重新检查题目条件与计算顺序。")}</p>{needsWorkCriteria.length > 0 && <span>需要修正：{needsWorkCriteria[0].criterion}</span>}</article></div>
      <section className={styles.rubric} aria-labelledby="rubric-title"><div className={styles.sectionHeading}><div><p className="eyebrow">EVIDENCE</p><h2 id="rubric-title">按评分标准看</h2></div><span>{responseText(item)}</span></div><div className={styles.rubricTable}><div className={styles.rubricHeader}><span>评分维度</span><span>得分</span><span>你的证据</span><span>评分说明</span></div>{item.criteria.map((criterion, index) => <article key={criterion.id || `${criterion.criterion}-${index}`} className={criterionTone(criterion)}><strong>{index + 1}. {criterion.criterion}</strong><b>{criterion.score} / {criterion.maxScore}</b><span>{criterion.evidence || "未找到足够证据"}</span><small>{criterionLabel(criterion)}</small></article>)}</div></section>
      <section className={styles.correction} aria-labelledby="correction-title"><div><p className="eyebrow">NEXT STEP</p><h2 id="correction-title"><PencilSimple size={20} />这样修改（先完成下一步）</h2><p>{needsWorkCriteria.length > 0 ? `先修正“${needsWorkCriteria[0].criterion}”，这次修改练习不会直接改写原评分。` : "把这次方法写成一句可以复用的检查规则。"}</p></div><div className={styles.correctionForm}><input aria-label="修改答案" value={correction} placeholder="输入你的修改" onChange={(event) => { setCorrection(event.target.value); setCorrectionSaved(false); }} /><button type="button" disabled={!correction.trim()} onClick={() => setCorrectionSaved(true)}>{correctionSaved ? "已记录修改" : "完成修改"}</button></div>{correctionSaved && <p className={styles.localNote} role="status">修改已保存在本次反馈中；完成下一组练习后，系统才会产生新的学习证据。</p>}</section>
      <div className={styles.mobileActions}><Link href="/learn"><Question size={18} />给我下一步</Link>{canAppeal && <button type="button" onClick={() => setAppealOpen((current) => !current)}><ShieldCheck size={18} />申请复核</button>}</div>
    </main><aside className={styles.side}>
      <section className={styles.updateCard}><h2><Target size={21} />这次会更新什么？</h2><div><CheckCircle size={17} /><span>正确性证据</span><b>已记录</b></div><div><CheckCircle size={17} /><span>{item.nodeTitle || "当前能力"}</span><b>{item.masteryEligible ? "建立中" : "待复核"}</b></div><div><CheckCircle size={17} /><span>常见错因记录</span><b>{needsWorkCriteria.length > 0 ? "已识别" : "暂无"}</b></div><small>只更新与本题相关的能力</small></section>
      <section className={styles.impactCard}><h2><Info size={21} />对首要瓶颈的影响</h2><strong>{item.masteryEligible ? "证据已增加" : "证据增加，但尚未解除"}</strong><p>{item.masteryEligible ? "这次结果可以进入当前规划的学习证据。" : "还需要复核或连续达标，系统不会把一次结果当成长期结论。"}</p><div><span>{item.masteryEligible ? "继续保持" : "还需 2 次连续达标"}</span><span>+</span><span>未见题复测</span></div></section>
      <section className={styles.nextCard}><h2><Sparkle size={21} />下一题</h2><strong>相似能力，不同题面</strong><p>完成下一组练习，验证这次反馈是否能迁移。</p><Link href="/learn">立即巩固 <ArrowRight size={17} /></Link></section>
      <section className={styles.appealCard}><div><h2><Question size={21} />不同意评分？</h2><p>{item.reviewStatus === "submitted" || item.reviewRequired ? "复核进行中，原评分会保留。" : canAppeal ? "复核期间将保留原评分，结果会在复核后更新。" : "评分达到可复核状态后，可以提交申诉。"}</p></div>{canAppeal && <button type="button" onClick={() => setAppealOpen((current) => !current)}>{appealOpen ? "收起" : "申请复核"}<ArrowRight size={16} /></button>}</section>
      <section className={styles.parentCard}><h2>给家长的摘要</h2><p>{goodCriteria.length > 0 ? `孩子已经掌握${goodCriteria.map((criterion) => criterion.criterion).join("、")}；` : "这次还没有可确认的正确步骤；"}{needsWorkCriteria.length > 0 ? `下一步先修正${needsWorkCriteria[0].criterion}，再用复测确认。` : "下一步保持练习并观察迁移。"}</p></section>
    </aside></div>
    {appealOpen && canAppeal && <form className={styles.appealForm} onSubmit={submitAppeal}><div><p className="eyebrow">APPEAL</p><h2>申请复核</h2><p>说明你认为哪一项证据需要重新查看。原评分不会被覆盖。</p></div><label>申诉理由<textarea required maxLength={2000} value={appealReason} onChange={(event) => setAppealReason(event.target.value)} placeholder="例如：我的答案中已经写出了第二步关系，但评分证据没有识别到。" /></label><label>希望的分数（可选）<input type="number" min="0" max={item.maxScore} step="0.5" value={requestedScore} onChange={(event) => setRequestedScore(event.target.value)} /></label><button type="submit" disabled={busy || !appealReason.trim()}>{busy ? <CircleNotch size={17} className={styles.spinner} /> : <PaperPlaneTilt size={17} />}{busy ? "正在提交" : "提交复核申请"}</button></form>}
    <footer className={styles.aiBar}><span><Sparkle size={23} /></span><input aria-label="向 AI 提问" disabled placeholder="问我为什么扣这一分…" /><button type="button" disabled aria-label="发送问题"><PaperPlaneTilt size={18} /></button><Link href="#correction-title"><Question size={17} />解释错因</Link><Link href="/learn"><Question size={17} />给我下一步</Link>{canAppeal && <button type="button" onClick={() => setAppealOpen((current) => !current)}><ShieldCheck size={17} />申请复核</button>}</footer>
    <nav className={styles.itemNav} aria-label="批改结果导航">{feedback.items.map((entry, index) => <button key={entry.attemptId} type="button" className={index === selectedPosition ? styles.itemActive : ""} onClick={() => { setSelectedPosition(index); setCorrection(""); setCorrectionSaved(false); }}>{index + 1}<span>{entry.score}/{entry.maxScore}</span></button>)}</nav>
  </section>;
}
