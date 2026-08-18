"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Brain,
  Check,
  ClockCounterClockwise,
  Database,
  FileText,
  Flag,
  MapPin,
  PaperPlaneRight,
  ShieldCheck,
  Sparkle,
  SpinnerGap,
  Target,
  TrendDown,
  TrendUp,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { aiPlannerContent as content } from "@/lib/ai-planner-content.zh-SG";
import type {
  PlanBand,
  PlanEvidence,
  PSLEDecisionPlan,
  PSLEPlanProfile,
  PSLEPlanResponse,
  PSLERecommendation,
} from "@/lib/ai-plan";
import styles from "./pathway-planner.module.css";

const initialProfile: PSLEPlanProfile = {
  stage: "p6",
  scoreLow: 8,
  scoreHigh: 12,
  postalCode: "560123",
  coedOnly: false,
  preferIp: false,
  ambition: "balanced",
  citizenship: "sg-citizen",
  studentLabel: content.profile.student,
};

const bandIcons = { reach: TrendUp, match: Target, safe: ShieldCheck };

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-SG", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
}

function localize<T extends Record<string, string>>(dictionary: T, key: string) {
  return dictionary[key as keyof T] ?? key;
}

export function PathwayPlanner() {
  const [plans, setPlans] = useState<PSLEDecisionPlan[]>([]);
  const [activeVersion, setActiveVersion] = useState(0);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedEvidence, setSelectedEvidence] = useState<{ school: string; evidence: PlanEvidence[] } | null>(null);

  const activePlan = plans.find((plan) => plan.version === activeVersion) ?? plans.at(-1);
  const previousPlan = activePlan ? plans.find((plan) => plan.version === activePlan.version - 1) : undefined;
  const previousSlugs = useMemo(() => new Set(previousPlan?.recommendations.map((item) => item.slug) ?? []), [previousPlan]);

  async function generatePlan(prompt: string, profile = activePlan?.profile ?? initialProfile, currentVersion = activePlan?.version ?? 0) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: prompt, currentVersion, profile }),
      });
      const payload = (await response.json()) as PSLEPlanResponse & { error?: string };
      if (!response.ok || !payload.data) throw new Error(payload.error ?? "Unable to generate plan");
      setPlans((current) => [...current.filter((plan) => plan.version !== payload.data.version), payload.data]);
      setActiveVersion(payload.data.version);
      setMessage("");
    } catch {
      setError(content.errorTitle);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: content.initialPrompt, currentVersion: 0, profile: initialProfile }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = (await response.json()) as PSLEPlanResponse & { error?: string };
        if (!response.ok || !payload.data) throw new Error(payload.error ?? "Unable to generate plan");
        return payload.data;
      })
      .then((plan) => {
        setPlans([plan]);
        setActiveVersion(plan.version);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        setError(content.errorTitle);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim() || loading) return;
    void generatePlan(message.trim());
  }

  const grouped = useMemo(() => {
    const result: Record<PlanBand, PSLERecommendation[]> = { reach: [], match: [], safe: [] };
    for (const recommendation of activePlan?.recommendations ?? []) result[recommendation.band].push(recommendation);
    return result;
  }, [activePlan]);

  return (
    <section className={styles.page}>
      <div className={`container ${styles.hero}`}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><Sparkle size={16} weight="fill" />{content.eyebrow}</span>
          <h1>{content.title}</h1>
          <p>{content.subtitle}</p>
        </div>
        <Image className={styles.familyImage} src="/assets/pathway-family.png" alt={content.familyImageAlt} width={244} height={160} priority />
      </div>

      <div className={`container ${styles.profileBar}`} aria-label={content.profileTitle}>
        <div className={styles.profileHeading}><Brain size={22} weight="duotone" /><span><small>{content.profileTitle}</small><strong>{content.profile.student}</strong></span></div>
        <div className={styles.profileFact}><Flag size={18} /><span>{content.profile.stage}</span></div>
        <div className={styles.profileFact}><Target size={18} /><span>{activePlan ? `${content.scorePrefix} ${activePlan.profile.scoreLow}–${activePlan.profile.scoreHigh}` : content.profile.score}</span></div>
        <div className={styles.profileFact}><MapPin size={18} /><span>{content.profile.location}</span></div>
        <div className={styles.profileFact}><ShieldCheck size={18} /><span>{content.profile.citizenship}</span></div>
        <div className={styles.coverage}><span>{content.profileCoverage}</span><strong>82%</strong><i><b /></i></div>
      </div>

      <div className={`container ${styles.workspace}`}>
        <aside className={styles.timeline} aria-label={content.timelineTitle}>
          <h2>{content.timelineTitle}</h2>
          <ol>
            {content.timeline.map((item, index) => <li className={styles[item.state]} key={item.label}>
              <span>{item.state === "done" ? <Check size={14} weight="bold" /> : index + 1}</span>
              <div><strong>{item.label}</strong><small>{item.note}</small></div>
            </li>)}
          </ol>
          <div className={styles.timelineImage}><Image src="/assets/pathway-skyline.png" alt="" width={220} height={114} /></div>
        </aside>

        <main className={styles.planningCanvas}>
          <section className={styles.conclusion}>
            <div className={styles.aiMark}><Sparkle size={22} weight="fill" /></div>
            <div><span>{content.aiConclusion} · V{activePlan?.version ?? 1}</span><h2>{content.conclusionTitle}</h2><p>{content.conclusionBody}</p></div>
          </section>

          <div className={styles.versionRow}>
            <div><ClockCounterClockwise size={18} /><strong>{content.versions}</strong></div>
            <div className={styles.versionTabs}>
              {plans.map((plan) => <button className={plan.version === activePlan?.version ? styles.activeVersion : ""} type="button" onClick={() => setActiveVersion(plan.version)} key={plan.version}>
                V{plan.version}{plan.version === plans.at(-1)?.version && <small>{content.currentVersion}</small>}
              </button>)}
            </div>
          </div>

          {loading && !activePlan && <section className={styles.loadingState}><SpinnerGap size={28} className={styles.spinner} /><div><h2>{content.emptyTitle}</h2><p>{content.emptyBody}</p></div></section>}
          {error && !activePlan && <section className={styles.errorState}><WarningCircle size={28} /><div><h2>{content.errorTitle}</h2><button type="button" onClick={() => void generatePlan(content.retryPrompt, initialProfile, 0)}>{content.retry}</button></div></section>}

          {activePlan && <div className={styles.bandStack}>
            {(["reach", "match", "safe"] as PlanBand[]).map((band) => {
              const Icon = bandIcons[band];
              return <section className={`${styles.bandSection} ${styles[band]}`} key={band}>
                <header><span><Icon size={18} weight="duotone" /><strong>{content.band[band]}</strong></span><p>{content.bandNote[band]}</p></header>
                <div className={styles.schoolGrid}>
                  {grouped[band].map((school) => {
                    const isNew = previousPlan && !previousSlugs.has(school.slug);
                    const TrendIcon = school.trend === "harder" ? TrendDown : school.trend === "easier" ? TrendUp : Target;
                    return <article className={styles.schoolCard} key={school.slug}>
                      <div className={styles.schoolTitle}>
                        <div><small>{school.planningArea || "Singapore"}</small><h3>{school.name}</h3></div>
                        {isNew && <span className={styles.changedBadge}>{content.changed}</span>}
                      </div>
                      <div className={styles.schoolMetrics}>
                        <div><small>{school.academicYear} {content.cutoffLabel}</small><strong>AL {school.cutoffLow}–{school.cutoffHigh}</strong></div>
                        <div><small>{content.programmeLabel}</small><strong>{school.programme}</strong></div>
                      </div>
                      <div className={styles.schoolMeta}>
                        <span><TrendIcon size={15} />{content.trend[school.trend]}</span>
                        <span>{content.confidenceLabel}：{content.confidence[school.confidence]}</span>
                      </div>
                      <div className={styles.cardActions}>
                        <button type="button" onClick={() => setSelectedEvidence({ school: school.name, evidence: school.evidence })}><Database size={15} />{school.evidence.length} {content.evidenceCountSuffix}</button>
                        <Link href={`/schools/${school.slug}`}>{content.openSchool}<ArrowRight size={14} /></Link>
                      </div>
                    </article>;
                  })}
                </div>
              </section>;
            })}
          </div>}
        </main>

        <aside className={styles.watchtower}>
          <div className={styles.watchHeading}><WarningCircle size={22} weight="duotone" /><div><h2>{content.watchTitle}</h2><p>{content.watchSubtitle}</p></div></div>
          {activePlan?.appliedSteering.length ? <section className={styles.appliedRules}><h3>{content.appliedTitle}</h3>{activePlan.appliedSteering.map((rule) => <span key={rule}><Check size={13} />{localize(content.applied, rule)}</span>)}</section> : null}
          <section className={styles.riskList}>
            <h3>{content.riskTitle}</h3>
            {(activePlan?.risks ?? []).map((risk) => <div key={`${risk.code}-${risk.schoolName ?? "general"}`}><WarningCircle size={17} /><p><strong>{risk.schoolName}</strong>{localize(content.risks, risk.code)}</p></div>)}
            {(activePlan?.limitations ?? []).map((item) => <div className={styles.limit} key={item}><ShieldCheck size={17} /><p>{localize(content.limitations, item)}</p></div>)}
          </section>
          <section className={styles.dataStatus}><span><Database size={18} />{content.lastUpdated}</span><strong>{activePlan ? formatDate(activePlan.dataAsOf) : "—"}</strong><small>{content.engineNote}</small></section>
        </aside>
      </div>

      <form className={styles.composer} onSubmit={submitMessage}>
        <div className={styles.composerInner}>
          <div className={styles.composerHeading}><Sparkle size={19} weight="fill" /><label htmlFor="planner-message">{content.composerLabel}</label><span>{content.hint}</span></div>
          <div className={styles.steeringChips}>{content.steering.map((item) => <button type="button" disabled={loading} onClick={() => void generatePlan(item)} key={item}>{item}</button>)}</div>
          <div className={styles.inputRow}><input id="planner-message" value={message} onChange={(event) => setMessage(event.target.value)} placeholder={content.composerPlaceholder} disabled={loading} /><button type="submit" disabled={loading || !message.trim()}>{loading ? <SpinnerGap className={styles.spinner} size={18} /> : <PaperPlaneRight size={18} weight="fill" />}<span>{content.send}</span></button></div>
          {error && activePlan && <p className={styles.inlineError}>{error}，{content.inlineErrorSuffix}</p>}
        </div>
      </form>

      {selectedEvidence && <div className={styles.drawerBackdrop} role="presentation" onMouseDown={() => setSelectedEvidence(null)}>
        <aside className={styles.evidenceDrawer} role="dialog" aria-modal="true" aria-labelledby="evidence-title" onMouseDown={(event) => event.stopPropagation()}>
          <button className={styles.closeDrawer} type="button" onClick={() => setSelectedEvidence(null)} aria-label={content.evidenceClose}><X size={22} /></button>
          <span className={styles.drawerEyebrow}><Database size={16} />{selectedEvidence.school}</span>
          <h2 id="evidence-title">{content.evidenceTitle}</h2>
          <p>{content.evidenceIntro}</p>
          <div className={styles.evidenceList}>{selectedEvidence.evidence.map((evidence) => <article key={evidence.id}>
            <div><FileText size={18} /><strong>{localize(content.evidenceKind, evidence.kind)}</strong></div>
            <p>{localize(content.method, evidence.method)}</p>
            <small>{content.snapshotLabel} #{evidence.sourceDocumentId} · {formatDate(evidence.retrievedAt)}</small>
          </article>)}</div>
          <button className={styles.drawerButton} type="button" onClick={() => setSelectedEvidence(null)}>{content.evidenceClose}</button>
        </aside>
      </div>}
    </section>
  );
}
