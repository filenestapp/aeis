"use client";

import { useState } from "react";
import { Check, CircleNotch, ArrowClockwise, WarningCircle } from "@phosphor-icons/react";
import type { GrowthTask, StudentGrowth } from "@/lib/growth-contract";
import { growthContent as content } from "@/lib/growth-content.zh-SG";
import styles from "./bottleneck-panel.module.css";

function idempotencyKey(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefix}-${Date.now()}`;
}

function taskLabel(task: GrowthTask) {
  const code = typeof task.metadata.code === "string" ? task.metadata.code : task.title;
  return content.taskLabels[code] ?? task.title;
}

export function BottleneckPanel({ studentId, initialGrowth }: Readonly<{ studentId: string; initialGrowth: StudentGrowth }>) {
  const [growth, setGrowth] = useState(initialGrowth);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottleneck = growth.activeBottleneck;
  const intervention = growth.intervention;
  const bottleneckLabel = bottleneck?.category === "decision_uncertainty" ? content.uncertainty : bottleneck?.category === "academic_knowledge" ? content.knowledgeBottleneck : bottleneck?.category === "academic_execution" ? content.executionBottleneck : bottleneck?.category;
  const bottleneckDetail = bottleneck?.category === "decision_uncertainty" ? content.evidenceMissingDetail : bottleneck?.category === "academic_knowledge" ? content.knowledgeDetail : bottleneck?.category === "academic_execution" ? content.executionDetail : content.evidenceMissingDetail;

  async function recompute() {
    if (busy) return;
    setBusy("recompute"); setError(null);
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/growth`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey("growth") }, body: "{}",
      });
      const payload = await response.json() as { data?: StudentGrowth; error?: { code?: string } };
      if (!response.ok || !payload.data) { setError(payload.error?.code === "GROWTH_GOAL_REQUIRED" ? content.goalRequired : content.serviceError); return; }
      setGrowth(payload.data);
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function updateTask(task: GrowthTask) {
    if (busy) return;
    const status = task.status === "completed" ? "todo" : "completed";
    setBusy(task.id); setError(null);
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey("task") },
        body: JSON.stringify({ status, expectedUpdatedAt: task.updatedAt }),
      });
      const payload = await response.json() as { data?: StudentGrowth; error?: { code?: string } };
      if (!response.ok || !payload.data) { setError(payload.error?.code === "TASK_VERSION_CONFLICT" ? content.conflictError : content.serviceError); return; }
      setGrowth(payload.data);
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  return <section className={styles.card} aria-label={content.eyebrow}>
    <div className={styles.heading}><div><p className="eyebrow">{content.eyebrow}</p><h2>{content.title}</h2><p>{content.intro}</p></div><button type="button" className={styles.refresh} disabled={Boolean(busy)} onClick={recompute}>{busy === "recompute" ? <CircleNotch size={17} className={styles.spinner} /> : <ArrowClockwise size={17} />}{busy === "recompute" ? content.regenerating : content.regenerate}</button></div>
    <div className={styles.body}>
      {error && <div role="alert" className={styles.error}><WarningCircle size={18} />{error}</div>}
      {!bottleneck && growth.status === "evidence_collected" && <article className={styles.resolved}><p className={styles.label}>{content.evidenceCollected}</p><h3>{content.evidenceCollected}</h3><p>{content.evidenceCollectedBody}</p><small>{content.evidenceCollectedAction}</small></article>}
      {!bottleneck && growth.status !== "evidence_collected" && <p className={styles.empty}>{content.empty}</p>}
      {bottleneck && <><div className={styles.grid}>
        <article className={styles.bottleneck}><p className={styles.label}>{content.primary}</p><h3><strong>{bottleneckLabel}</strong></h3><p>{bottleneckDetail}</p><div className={styles.meta}><div><span>{content.reason}</span><b>{bottleneckLabel}</b></div><div><span>{content.hypothesis}</span><b>{bottleneckDetail}</b></div></div></article>
        {intervention && <article className={styles.intervention}><p className={styles.label}>{content.intervention}</p><h3>{intervention.title === "growth.subject_diagnostic" ? content.uncertainty : intervention.title === "growth.math_practice" ? content.knowledgeBottleneck : intervention.title}</h3><p>{bottleneckDetail}</p><p><strong>{content.success}：</strong>{content.evidenceCollectedAction}</p><p><strong>{content.reassessment}：</strong>{content.evidenceCollectedAction}</p><p><strong>{content.load}：</strong>{intervention.loadMinutes} {content.minutes}</p></article>}
      </div><div className={styles.taskHeading}><h3>{content.tasks}</h3><span>{growth.tasks.filter((task) => task.status === "completed").length} / {growth.tasks.length} {content.complete}</span></div><ol className={styles.tasks}>{growth.tasks.map((task) => <li key={task.id} className={`${styles.task} ${task.status === "completed" ? styles.taskDone : ""}`}><button type="button" className={styles.checkbox} disabled={busy === task.id} aria-label={task.status === "completed" ? content.markTodo : content.markComplete} onClick={() => updateTask(task)}>{busy === task.id ? <CircleNotch size={14} className={styles.spinner} /> : task.status === "completed" ? <Check size={15} weight="bold" /> : null}</button><div className={styles.taskText}><strong>{taskLabel(task)}</strong><span>{task.description}</span><small>{task.estimatedMinutes} {content.minutes} · {task.status === "completed" ? content.complete : content.start}</small></div></li>)}</ol></>}
    </div>
  </section>;
}
