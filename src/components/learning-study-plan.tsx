"use client";
import { useState } from "react";
import type { StudyPlan } from "@/lib/learning-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getLearningToolsContent } from "@/lib/learning-tools-content";
import { localizedPath } from "@/lib/locale";
import { useLocale } from "./locale-provider";
import styles from "./learning-tools.module.css";
export function LearningStudyPlan({ plan, studentId }: { plan: StudyPlan; studentId: string }) {
  const locale = useLocale(), copy = getLearningToolsContent(locale);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function start(action: StudyPlan["actions"][number]) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/learning`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": createIdempotencyKey("study-plan") }, body: JSON.stringify({subject:action.subject,sessionType:action.sessionType,knowledgeNodeKey:action.nodeKey,limit:3}) });
      const payload = await response.json();
      if (!response.ok || typeof payload.data?.id !== "string") throw new Error("Session is unavailable");
      window.location.assign(localizedPath(locale, `/learn/session/${payload.data.id}`));
    } catch { setError(copy.failed); setBusy(false); }
  }
  return <section className={styles.panel} aria-label={copy.planTitle}><h2>{copy.planTitle}</h2><p>{plan.weeklyMinutes} {copy.budget} · {copy.review} {plan.reviewOn}</p>{plan.budgetAssumed && <p className={styles.note}>{copy.assumed}</p>}<p>{plan.assessedSkills} / {plan.availableSkills} {copy.coverage}</p><p className={styles.note}>{copy.coverageNote}</p>{error && <p role="alert">{error}</p>}<ol className={styles.list}>{plan.actions.map(action => <li className={styles.item} key={`${action.subject}-${action.nodeKey}`}><strong>{copy.subjects[action.subject as keyof typeof copy.subjects] ?? action.subject} · {action.nodeTitle}</strong><p>{action.description}</p>{action.sourceUrl && <a href={action.sourceUrl} target="_blank" rel="noreferrer">{copy.source}</a>}<p>{copy.reasons[action.reason as keyof typeof copy.reasons]} · {action.minutes} min</p><button disabled={busy} onClick={() => void start(action)}>{copy.start}</button></li>)}</ol></section>;
}
