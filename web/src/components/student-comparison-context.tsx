"use client";

import Link from "next/link";
import { ArrowRight, CircleNotch, Info, LockKey, Target } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import type { SchoolDetail } from "@/lib/api";
import type { StudentGrowth } from "@/lib/growth-contract";
import type { DecisionPlan } from "@/lib/planning-contract";
import type { StudentList, StudentProfile } from "@/lib/student-contract";
import { useLocale } from "@/components/locale-provider";
import { getComparisonContent, type ComparisonContent } from "@/lib/comparison-content";
import { localizedPath } from "@/lib/locale";
import styles from "./student-comparison-context.module.css";

type ContextState = "idle" | "loading" | "unauthenticated" | "empty" | "ready" | "error";

type StudentListResponse = { data?: StudentList };
type DataResponse<T> = { data?: T };

function latestCutoff(school: SchoolDetail) {
  return [...school.cutoffs].sort((a, b) => b.academicYear.localeCompare(a.academicYear))[0];
}

function numericField(student: StudentProfile, key: string) {
  const value = student.fields[key]?.value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const match = value.match(/\d+(?:\.\d+)?/);
    if (match) return Number(match[0]);
  }
  return undefined;
}

function stageLabel(content: ComparisonContent, stage: StudentProfile["currentStage"]) {
  return stage ? content.stageLabels[stage] : undefined;
}

function bottleneckLabel(content: ComparisonContent, category: string | undefined) {
  if (!category) return content.contextNoBottleneck;
  return content.bottleneckLabels[category as keyof typeof content.bottleneckLabels] ?? content.contextNoBottleneck;
}

function scoreGuidance(content: ComparisonContent, score: number | undefined, school: SchoolDetail) {
  if (score === undefined) return content.contextNoEvidence;
  const cutoff = latestCutoff(school);
  const upper = cutoff?.scoreHigh;
  if (upper === undefined || !["secondary", "jc"].includes(school.data.level)) return content.contextStageOnly;
  return score <= upper ? content.contextWithinRange : content.contextAboveRange;
}

export function StudentComparisonContext({ schools }: Readonly<{ schools: SchoolDetail[] }>) {
  const locale = useLocale();
  const content = getComparisonContent(locale);
  const [state, setState] = useState<ContextState>("idle");
  const [student, setStudent] = useState<StudentProfile>();
  const [growth, setGrowth] = useState<StudentGrowth>();
  const [plan, setPlan] = useState<DecisionPlan | null>();

  useEffect(() => {
    let mounted = true;
    async function load() {
      setState("loading");
      try {
        const response = await fetch("/api/students", { cache: "no-store" });
        if (response.status === 401) {
          if (mounted) setState("unauthenticated");
          return;
        }
        if (!response.ok) throw new Error("student list unavailable");
        const payload = await response.json() as StudentListResponse;
        const list = payload.data;
        const current = list?.students.find((item) => item.id === list.currentStudentId) ?? list?.students[0];
        if (!current) {
          if (mounted) setState("empty");
          return;
        }
        const [growthResponse, planResponse] = await Promise.all([
          fetch(`/api/students/${encodeURIComponent(current.id)}/growth`, { cache: "no-store" }),
          fetch(`/api/students/${encodeURIComponent(current.id)}/plans`, { cache: "no-store" }),
        ]);
        const growthPayload = growthResponse.ok ? await growthResponse.json() as DataResponse<StudentGrowth> : undefined;
        const planPayload = planResponse.ok ? await planResponse.json() as DataResponse<{ plan?: DecisionPlan | null }> : undefined;
        if (!mounted) return;
        setStudent(current);
        setGrowth(growthPayload?.data);
        setPlan(planPayload?.data?.plan ?? null);
        setState("ready");
      } catch {
        if (mounted) setState("error");
      }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  const score = useMemo(() => student ? numericField(student, "estimated_psle_score") : undefined, [student]);
  if (state === "idle" || state === "loading") return <section className={styles.card} aria-label={content.contextTitle}><div className={styles.loading}><CircleNotch size={18} className={styles.spinner} />{content.contextLoading}</div></section>;
  if (state === "unauthenticated") return <section className={styles.card} aria-label={content.contextTitle}><div className={styles.privateState}><LockKey size={22} weight="duotone" /><div><p className="eyebrow">{content.contextEyebrow}</p><h2>{content.contextTitle}</h2><p>{content.contextIntro}</p></div><Link href={localizedPath(locale, "/login")} className={styles.action}>{content.contextSignIn}<ArrowRight size={16} /></Link></div></section>;
  if (state === "empty") return <section className={styles.card} aria-label={content.contextTitle}><div className={styles.privateState}><Target size={22} weight="duotone" /><div><p className="eyebrow">{content.contextEyebrow}</p><h2>{content.contextTitle}</h2><p>{content.contextNoProfile}</p></div><Link href={localizedPath(locale, "/onboarding/students/new")} className={styles.action}>{content.contextCreateProfile}<ArrowRight size={16} /></Link></div></section>;
  if (state === "error" || !student) return null;

  const currentBottleneck = growth?.activeBottleneck;
  return <section className={styles.card} aria-labelledby="student-comparison-context-title">
    <div className={styles.heading}><div><p className="eyebrow">{content.contextEyebrow}</p><h2 id="student-comparison-context-title">{content.contextTitle}</h2><p>{content.contextIntro}</p></div><Link href={localizedPath(locale, "/plan")} className={styles.planLink}>{content.contextGoalReady}<ArrowRight size={15} /></Link></div>
    <div className={styles.summary}>
      <div><span>{content.contextCurrentStage}</span><strong>{stageLabel(content, student.currentStage) ?? content.contextStageOnly}</strong></div>
      <div><span>{content.contextScore}</span><strong>{score ?? "—"}</strong><small>{content.contextScoreHint}</small></div>
      <div><span>{content.contextBottleneck}</span><strong>{bottleneckLabel(content, currentBottleneck?.category)}</strong></div>
      <div><span>{content.contextGoalReady}</span><strong>{plan?.current ? content.contextGoalGenerated : content.contextGoalMissing}</strong></div>
    </div>
    <div className={styles.schoolGrid}>
      {schools.map((school) => <article className={styles.school} key={school.data.slug}><div className={styles.schoolHeader}><h3>{school.data.name}</h3><span>{content.contextFit}</span></div><p>{scoreGuidance(content, score, school)}</p><div className={styles.schoolMeta}>{latestCutoff(school)?.scoreHigh !== undefined && <span>{content.contextLatestReference(latestCutoff(school)?.scoreSystem ?? "", latestCutoff(school)?.scoreHigh ?? 0)}</span>}<Link href={localizedPath(locale, `/schools/${school.data.slug}`)}>{content.contextViewDetails} <ArrowRight size={14} /></Link></div></article>)}
    </div>
    <div className={styles.disclaimer}><Info size={17} /><span>{content.contextNotAdmission}</span></div>
  </section>;
}
