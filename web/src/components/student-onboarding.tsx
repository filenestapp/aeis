"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle, Info, MapPin, ShieldCheck, SpinnerGap, TrendUp, WarningCircle } from "@phosphor-icons/react";
import { isAPIError } from "@/lib/auth-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { isStudentProfile, type FieldPatch, type StudentProfile } from "@/lib/student-contract";
import { LegalProfileConsent, useLegalPolicy } from "@/components/legal-provider";
import { useLocale } from "@/components/locale-provider";
import { getStudentOnboardingContent } from "@/lib/student-onboarding-content";
import { localizedPath } from "@/lib/locale";
import { OneMapAutocomplete } from "@/components/onemap-autocomplete";
import { SchoolAutocomplete } from "@/components/school-autocomplete";
import styles from "@/app/(app)/onboarding/students/new/onboarding.module.css";

type SaveState = "idle" | "saving" | "saved" | "error";

function knownString(student: StudentProfile | undefined, key: string): string {
  const field = student?.fields[key];
  return field?.status === "known" && typeof field.value === "string" ? field.value : "";
}

function knownNumber(student: StudentProfile | undefined, key: string): string {
  const field = student?.fields[key];
  return field?.status === "known" && typeof field.value === "number" ? String(field.value) : "";
}

function idempotencyKey(reference: React.MutableRefObject<Record<string, string>>, operation: string): string {
  if (!reference.current[operation]) reference.current[operation] = createIdempotencyKey("student-profile");
  return reference.current[operation];
}

export function StudentOnboarding({ initialStudent, atLimit }: { initialStudent?: StudentProfile; atLimit: boolean }) {
  const locale = useLocale();
  const content = getStudentOnboardingContent(locale);
  const { policyVersion } = useLegalPolicy();
  const router = useRouter();
  const keys = useRef<Record<string, string>>({});
  const [student, setStudent] = useState(initialStudent);
  const [step, setStep] = useState(() => initialStudent ? Math.min(initialStudent.onboardingStep + 1, 5) : 1);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(initialStudent?.onboardingStatus === "completed");
  const [displayName, setDisplayName] = useState(initialStudent?.displayName ?? "");
  const [consent, setConsent] = useState(Boolean(initialStudent));
  const [stage, setStage] = useState(initialStudent?.currentStage ?? "");
  const [citizenship, setCitizenship] = useState(() => {
    const field = initialStudent?.fields.citizenship;
    return field?.status === "unknown" ? "unknown" : knownString(initialStudent, "citizenship");
  });
  const [studentGender, setStudentGender] = useState(() => {
    const field = initialStudent?.fields.student_gender;
    return field?.status === "unknown" ? "unknown" : knownString(initialStudent, "student_gender");
  });
  const [postalCode, setPostalCode] = useState(knownString(initialStudent, "postal_code"));
  const [locationQuery, setLocationQuery] = useState(() => knownString(initialStudent, "home_address") || knownString(initialStudent, "postal_code"));
  const [currentSchool, setCurrentSchool] = useState(knownString(initialStudent, "current_school"));
  const [estimatedScore, setEstimatedScore] = useState(knownNumber(initialStudent, "estimated_psle_score"));
  const [targetSchool, setTargetSchool] = useState(knownString(initialStudent, "target_school"));
  const [planningPriority, setPlanningPriority] = useState(knownString(initialStudent, "planning_priority"));

  const completion = student?.completeness.percent ?? 0;
  const currentStepName = content.steps[step - 1];

  function dirty() {
    setSaveState("idle");
    setError("");
    keys.current = {};
  }

  async function readStudentResponse(response: Response): Promise<StudentProfile> {
    const payload: unknown = await response.json();
    if (!response.ok) {
      if (isAPIError(payload) && payload.error.code === "STUDENT_PROFILE_VERSION_CONFLICT") throw new Error("version_conflict");
      if (isAPIError(payload) && payload.error.code === "STUDENT_PROFILE_INCOMPLETE") throw new Error("incomplete");
      throw new Error("generic");
    }
    const data = payload && typeof payload === "object" && "data" in payload ? (payload as { data?: unknown }).data : undefined;
    if (!isStudentProfile(data)) throw new Error("generic");
    return data;
  }

  function handleSaveError(reason: unknown) {
    const code = reason instanceof Error ? reason.message : "generic";
    setError(code === "version_conflict" ? content.versionConflict : code === "incomplete" ? content.incompleteError : content.genericError);
    setSaveState("error");
  }

  async function createStudent() {
    setSaveState("saving");
    setError("");
    try {
      const response = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey(keys, "create") },
        body: JSON.stringify({ displayName: displayName.trim(), consent: { accepted: consent, policyVersion } }),
      });
      const saved = await readStudentResponse(response);
      setStudent(saved);
      setStep(2);
      setSaveState("saved");
      keys.current = {};
      router.refresh();
    } catch (reason) {
      handleSaveError(reason);
    }
  }

  async function patchStudent(fields: FieldPatch[], nextStep: number, completeOnboarding = false) {
    if (!student) return;
    setSaveState("saving");
    setError("");
    const operation = `${student.id}:${student.profileVersion}:${step}:${completeOnboarding}`;
    try {
      const response = await fetch(`/api/students/${student.id}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey(keys, operation) },
        body: JSON.stringify({
          expectedVersion: student.profileVersion,
          onboardingStep: step,
          completeOnboarding,
          fields,
        }),
      });
      const saved = await readStudentResponse(response);
      setStudent(saved);
      setSaveState("saved");
      keys.current = {};
      if (completeOnboarding) {
        setCompleted(true);
        router.refresh();
      } else {
        setStep(nextStep);
      }
    } catch (reason) {
      handleSaveError(reason);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveState === "saving") return;
    if (step === 1) {
      if (!displayName.trim() || !consent) return;
      void createStudent();
      return;
    }
    if (step === 2) {
      if (!stage) return;
      void patchStudent([{ key: "stage", status: "known", value: stage }], 3);
      return;
    }
    if (step === 3) {
      if (!citizenship || !studentGender || (postalCode && !/^[0-9]{6}$/.test(postalCode)) || (estimatedScore && (+estimatedScore < 4 || +estimatedScore > 32))) return;
      const fields: FieldPatch[] = [
        citizenship === "unknown" ? { key: "citizenship", status: "unknown" } : { key: "citizenship", status: "known", value: citizenship },
        studentGender === "unknown" ? { key: "student_gender", status: "unknown" } : { key: "student_gender", status: "known", value: studentGender },
        postalCode ? { key: "postal_code", status: "known", value: postalCode } : { key: "postal_code", status: "unknown" },
        locationQuery.trim() && !/^[0-9]{6}$/.test(locationQuery.trim()) ? { key: "home_address", status: "known", value: locationQuery.trim() } : { key: "home_address", status: "unknown" },
        currentSchool.trim() ? { key: "current_school", status: "known", value: currentSchool.trim() } : { key: "current_school", status: "unknown" },
        estimatedScore ? { key: "estimated_psle_score", status: "known", value: +estimatedScore } : { key: "estimated_psle_score", status: "unknown" },
      ];
      void patchStudent(fields, 4);
      return;
    }
    if (step === 4) {
      if (!planningPriority) return;
      void patchStudent([
        targetSchool.trim() ? { key: "target_school", status: "known", value: targetSchool.trim() } : { key: "target_school", status: "unknown" },
        { key: "planning_priority", status: "known", value: planningPriority },
      ], 5);
      return;
    }
    void patchStudent([], 5, true);
  }

  if (atLimit && !student) {
    return <div className={styles.limitState}><WarningCircle size={42} weight="duotone" /><h1>{content.limitTitle}</h1><p>{content.limitBody}</p><Link href={localizedPath(locale, "/plan")}>{content.returnToPlan}</Link></div>;
  }

  if (completed) {
    return <div className={styles.successState}><CheckCircle size={54} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.confirm.successTitle}</h1><p>{content.confirm.successBody}</p><Link href={localizedPath(locale, "/plan")}>{content.confirm.openPlan}<ArrowRight size={18} /></Link></div>;
  }

  return <div className={styles.page}>
    <div className={styles.mobileProgress}><span>{content.stepProgress(step)}</span><div><i style={{ width: `${step * 20}%` }} /></div></div>
    <aside className={styles.stepRail} aria-label={content.stepsLabel}>
      <p>{content.stepProgress(step)}</p>
      <ol>{content.steps.map((label, index) => {
        const number = index + 1;
        const done = number < step;
        return <li key={label} className={number === step ? styles.currentStep : done ? styles.completedStep : ""}><span>{done ? <Check size={16} weight="bold" /> : number}</span><strong>{label}</strong></li>;
      })}</ol>
    </aside>
    <form className={styles.form} onSubmit={submit}>
      <section className={styles.panel}>
        <p className="eyebrow">{content.eyebrow}</p>
        {step === 1 && <><h1>{content.basic.title}</h1><p className={styles.description}>{content.basic.description}</p><div className={styles.field}><label htmlFor="student-name">{content.basic.nameLabel}</label><input id="student-name" value={displayName} maxLength={80} required placeholder={content.basic.namePlaceholder} onChange={(event) => { setDisplayName(event.target.value); dirty(); }} /></div><label className={styles.consent}><input type="checkbox" checked={consent} onChange={(event) => { setConsent(event.target.checked); dirty(); }} /><span><LegalProfileConsent fallback={content.basic.consent} /></span></label><p className={styles.privacy}><ShieldCheck size={20} />{content.basic.privacy}</p></>}
        {step === 2 && <><h1>{content.stage.title}</h1><p className={styles.description}>{content.stage.description}</p><div className={styles.optionGrid}>{content.stage.options.map((option) => <label key={option.value} className={stage === option.value ? styles.selectedOption : ""}><input type="radio" name="stage" value={option.value} checked={stage === option.value} onChange={() => { setStage(option.value as typeof stage); dirty(); }} /><strong>{option.title}</strong><span>{option.subtitle}</span><small>{option.detail}</small>{stage === option.value && <CheckCircle size={22} weight="fill" />}</label>)}</div></>}
        {step === 3 && <><h1>{content.current.title}</h1><p className={styles.description}>{content.current.description}</p><div className={styles.fieldGrid}><div className={styles.field}><label htmlFor="citizenship">{content.current.citizenshipLabel}</label><select id="citizenship" required value={citizenship} onChange={(event) => { setCitizenship(event.target.value); dirty(); }}><option value="">{content.current.citizenshipPlaceholder}</option>{content.current.citizenshipOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></div><div className={styles.field}><label htmlFor="student-gender">{content.current.genderLabel}</label><select id="student-gender" required value={studentGender} onChange={(event) => { setStudentGender(event.target.value); dirty(); }}><option value="">{content.current.genderPlaceholder}</option>{content.current.genderOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></div><div className={styles.field}><label htmlFor="postal-code">{content.current.postalLabel}</label><OneMapAutocomplete id="postal-code" value={locationQuery} placeholder={content.current.postalPlaceholder} onChange={(value) => { setLocationQuery(value); if (/^[0-9]{6}$/.test(value.trim())) setPostalCode(value.trim()); else setPostalCode(""); dirty(); }} onSelect={(suggestion) => { setLocationQuery(suggestion.address); setPostalCode(suggestion.postal ?? ""); dirty(); }} /></div><div className={styles.field}><label htmlFor="current-school">{content.current.schoolLabel}</label><SchoolAutocomplete id="current-school" value={currentSchool} placeholder={content.current.schoolPlaceholder} onChange={(value) => { setCurrentSchool(value); dirty(); }} onSelect={(school) => { setCurrentSchool(school.name); dirty(); }} /></div><div className={styles.field}><label htmlFor="estimated-score">{content.current.scoreLabel}</label><input id="estimated-score" type="number" min={4} max={32} value={estimatedScore} placeholder={content.current.scorePlaceholder} onChange={(event) => { setEstimatedScore(event.target.value); dirty(); }} /></div></div><p className={styles.fieldHint}>{content.current.scoreHelp}</p><p className={styles.unknownNote}><Info size={18} />{content.current.unknownNote}</p></>}
        {step === 4 && <><h1>{content.goal.title}</h1><p className={styles.description}>{content.goal.description}</p><div className={styles.targetSchool}><div className={styles.field}><label htmlFor="target-school">{content.goal.targetSchoolLabel}</label><SchoolAutocomplete id="target-school" value={targetSchool} placeholder={content.goal.targetSchoolPlaceholder} onChange={(value) => { setTargetSchool(value); dirty(); }} onSelect={(school) => { setTargetSchool(school.name); dirty(); }} /><small>{content.goal.targetSchoolHelp}</small></div></div><div className={styles.goalGrid}>{content.goal.options.map((option) => <label key={option.value} className={planningPriority === option.value ? styles.selectedOption : ""}><input type="radio" name="priority" value={option.value} checked={planningPriority === option.value} onChange={() => { setPlanningPriority(option.value); dirty(); }} /><strong>{option.title}</strong><small>{option.detail}</small>{planningPriority === option.value && <CheckCircle size={22} weight="fill" />}</label>)}</div></>}
        {step === 5 && student && <><h1>{content.confirm.title}</h1><p className={styles.description}>{content.confirm.description}</p><dl className={styles.summary}><div><dt>{content.confirm.name}</dt><dd>{displayName}</dd></div><div><dt>{content.confirm.stage}</dt><dd>{content.stage.options.find((option) => option.value === stage)?.subtitle ?? content.confirm.unknown}</dd></div><div><dt>{content.confirm.citizenship}</dt><dd>{content.current.citizenshipOptions.find((option) => option.value === citizenship)?.label ?? content.confirm.unknown}</dd></div><div><dt>{content.confirm.gender}</dt><dd>{content.current.genderOptions.find((option) => option.value === studentGender)?.label ?? content.confirm.unknown}</dd></div><div><dt>{content.confirm.location}</dt><dd>{[locationQuery, currentSchool].filter(Boolean).join(" · ") || content.confirm.unknown}</dd></div><div><dt>{content.confirm.targetSchool}</dt><dd>{targetSchool || content.confirm.unknown}</dd></div><div><dt>{content.confirm.score}</dt><dd>{estimatedScore || content.confirm.unknown}</dd></div><div><dt>{content.confirm.priority}</dt><dd>{content.goal.options.find((option) => option.value === planningPriority)?.title ?? content.confirm.unknown}</dd></div></dl></>}
        {error && <p className={styles.error} role="alert"><WarningCircle size={18} />{error}</p>}
      </section>
      <footer className={styles.actions}>
        <button type="button" className={styles.previousButton} disabled={step === 1 || saveState === "saving"} onClick={() => { setStep((current) => Math.max(1, current - 1)); setError(""); }}><ArrowLeft size={18} />{content.previous}</button>
        <span className={styles.saveStatus} aria-live="polite">{saveState === "saving" && <><SpinnerGap className={styles.spinner} size={17} />{content.saving}</>}{saveState === "saved" && <><CheckCircle size={17} />{content.saved}</>}</span>
        <button type="submit" className={styles.nextButton} disabled={saveState === "saving" || step === 1 && (!displayName.trim() || !consent) || step === 2 && !stage || step === 3 && !citizenship || step === 4 && !planningPriority}>{step === 5 ? content.confirm.finish : `${content.next}：${content.steps[step] ?? currentStepName}`}<ArrowRight size={18} /></button>
      </footer>
    </form>
    <aside className={styles.helpColumn}>
      <section><h2>{content.help.title}</h2>{content.help.items.map((item, index) => <article key={item.title}><span>{index + 1}</span>{index === 0 ? <MapPin size={24} /> : index === 1 ? <TrendUp size={24} /> : <BookOpen size={24} />}<div><strong>{item.title}</strong><p>{item.body}</p></div></article>)}</section>
      <section className={styles.completeness}><h2>{content.help.completeness}</h2><strong>{completion}%</strong><div><i style={{ width: `${completion}%` }} /></div><p>{content.help.completenessBody}</p></section>
    </aside>
  </div>;
}
