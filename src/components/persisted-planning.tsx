"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle, CircleNotch, Info, Sparkle, WarningCircle } from "@phosphor-icons/react";
import type { DecisionPlan, EducationGoal } from "@/lib/planning-contract";
import { planningContent as content } from "@/lib/planning-content.zh-SG";
import styles from "./persisted-planning.module.css";

type SnapshotRecommendation = {
  slug?: string;
  name?: string;
  band?: "reach" | "match" | "safe";
  programme?: string;
  cutoffHigh?: number;
  academicYear?: string;
};

type SnapshotRisk = { code?: string; severity?: string; description?: string };

function recommendations(plan: DecisionPlan | null): SnapshotRecommendation[] {
  const value = plan?.current?.snapshot?.recommendations;
  return Array.isArray(value) ? value.filter((item): item is SnapshotRecommendation => Boolean(item && typeof item === "object")) : [];
}

function risks(plan: DecisionPlan | null): SnapshotRisk[] {
  const value = plan?.current?.snapshot?.risks;
  return Array.isArray(value) ? value.filter((item): item is SnapshotRisk => Boolean(item && typeof item === "object")) : [];
}

function idempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `planning-${Date.now()}`;
}

export function PersistedPlanning({ studentId, initialGoals, initialPlan }: Readonly<{
  studentId: string;
  initialGoals: EducationGoal[];
  initialPlan: DecisionPlan | null;
}>) {
  const router = useRouter();
  const [goals, setGoals] = useState(initialGoals);
  const [plan, setPlan] = useState(initialPlan);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentGoal = goals.find((goal) => goal.priority === "primary" && goal.state !== "archived") ?? goals[0];
  const groupedRecommendations = useMemo(() => {
    const groups: Record<"reach" | "match" | "safe", SnapshotRecommendation[]> = { reach: [], match: [], safe: [] };
    for (const item of recommendations(plan)) {
      if (item.band && item.band in groups) groups[item.band].push(item);
    }
    return groups;
  }, [plan]);

  async function createGoal() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/goals`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey() },
        body: JSON.stringify({ goalType: "secondary_school", target: { stage: "secondary", scenario: "psle" }, owner: "shared", priority: "primary" }),
      });
      const payload = await response.json() as { data?: EducationGoal; error?: { code?: string } };
      if (!response.ok || !payload.data) {
        setError(payload.error?.code === "GOAL_VERSION_CONFLICT" ? content.conflictError : content.serviceError);
        return;
      }
      setGoals((current) => [payload.data!, ...current.filter((goal) => goal.id !== payload.data!.id)]);
      router.refresh();
    } catch {
      setError(content.serviceError);
    } finally {
      setBusy(false);
    }
  }

  async function generatePlan() {
    if (busy || !currentGoal) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey() },
        body: JSON.stringify({ goalId: currentGoal.id, scenario: "psle" }),
      });
      const payload = await response.json() as { data?: { plan?: DecisionPlan }; error?: { code?: string } };
      if (!response.ok || !payload.data?.plan) {
        setError(payload.error?.code === "PLAN_EVIDENCE_INSUFFICIENT" ? content.unknownEvidence : content.serviceError);
        return;
      }
      setPlan(payload.data.plan);
      setGoals((current) => current.map((goal) => goal.id === currentGoal.id ? { ...goal, state: "active" } : goal));
      router.refresh();
    } catch {
      setError(content.serviceError);
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.card} aria-label={content.eyebrow}>
    <div className={styles.heading}>
      <div><p className="eyebrow">{content.eyebrow}</p><h2>{content.title}</h2><p>{content.intro}</p></div>
      {plan?.current && <span className={styles.versionBadge}>{content.version} V{plan.current.version}</span>}
    </div>

    {!currentGoal && <div className={styles.emptyState}>
      <div className={styles.iconCircle}><Sparkle size={24} weight="duotone" /></div>
      <div><h3>{content.createGoal}</h3><p>{content.goalDetail}</p></div>
      <button type="button" className={styles.primaryButton} disabled={busy} onClick={createGoal}>{busy ? content.generating : content.createGoal}<ArrowRight size={18} /></button>
    </div>}

    {currentGoal && <div className={styles.goalBar}>
      <div><span>{content.currentGoal}</span><strong>{content.goalType}</strong><small>{content.target}: {content.psle}</small></div>
      <span className={styles.goalState}>{currentGoal.state === "active" ? content.active : content.exploring}</span>
      {!plan && <button type="button" className={styles.primaryButton} disabled={busy} onClick={generatePlan}>{busy ? content.generating : content.generatePlan}<ArrowRight size={18} /></button>}
    </div>}

    {error && <div role="alert" className={styles.error}><WarningCircle size={19} /><span>{error}</span><button type="button" onClick={() => setError(null)}>{content.retry}</button></div>}

    {plan?.current && <div className={styles.planBody}>
      <div className={styles.planSummary}><div><h3>{content.planTitle}</h3><p>{content.versionHistory}</p></div><button type="button" className={styles.secondaryButton} disabled={busy} onClick={generatePlan}>{busy ? content.refreshing : content.refreshPlan}<Sparkle size={17} /></button></div>
      <div className={styles.bandGrid}>
        {(["reach", "match", "safe"] as const).map((band) => <section key={band} className={`${styles.band} ${styles[band]}`}>
          <header><strong>{content[band]}</strong><span>{groupedRecommendations[band].length}</span></header>
          <ul>{groupedRecommendations[band].map((item, index) => <li key={item.slug ?? `${band}-${index}`}><span>{item.name ?? "School"}</span><small>{item.programme ?? "—"}{item.cutoffHigh ? ` · AL ${item.cutoffHigh}` : ""}</small></li>)}</ul>
          {groupedRecommendations[band].length === 0 && <p className={styles.muted}>—</p>}
        </section>)}
      </div>
      <div className={styles.limitation}><Info size={18} /><p><strong>{content.limitation}</strong>{content.noProbability}</p></div>
      {risks(plan).length > 0 && <div className={styles.risks}><h4><WarningCircle size={17} />{content.limitation}</h4>{risks(plan).slice(0, 3).map((risk, index) => <p key={`${risk.code ?? "risk"}-${index}`}>{risk.description ?? risk.code}</p>)}</div>}
      <div className={styles.saved}><CheckCircle size={17} />{content.versionHistory}</div>
    </div>}
    {!plan && currentGoal && <div className={styles.waiting}><CircleNotch size={20} /><p>{content.goalDetail}</p></div>}
  </section>;
}
