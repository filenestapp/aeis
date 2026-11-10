import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { AppShell } from "@/components/app-shell";
import { LearningSessionView } from "@/components/learning-session";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getLearningContent } from "@/lib/learning-content";
import { resolveLearningSession } from "@/lib/learning-data";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { resolveStudentList } from "@/lib/student-data";
import styles from "./session.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getLearningContent(locale).sessionAria, robots: { index: false, follow: false } };
}

function Gate({ title, body, locale }: Readonly<{ title: string; body: string; locale: "zh-SG" | "en-SG" }>) {
  const content = getLearningContent(locale);
  return <section className={styles.gate}><span><WarningCircle size={28} weight="duotone" /></span><p className="eyebrow">{content.sessionAria}</p><h1>{title}</h1><p>{body}</p><Link href={localizedPath(locale, "/learn")}>{content.backToLearning} <ArrowRight size={16} /></Link></section>;
}

export default async function LearningSessionPage({ params }: Readonly<{ params: Promise<{ sessionId: string }> }>) {
  const { sessionId } = await params;
  const locale = await getRequestLocale();
  const content = getLearningContent(locale);
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return <Gate title={content.signInTitle} body={content.signInBody} locale={locale} />;
  const students = await resolveStudentList();
  const studentData = students.state === "ready" ? students.data : undefined;
  const sessionResolution = await resolveLearningSession(sessionId);
  const shellProps = {
    context: contextResolution.context,
    students: studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus })),
    currentStudentId: sessionResolution.state === "ready" ? sessionResolution.data.studentId : studentData?.currentStudentId,
    studentDataUnavailable: students.state === "unavailable",
  };
  if (sessionResolution.state !== "ready") return <AppShell {...shellProps} immersive><div className={styles.page}><Gate title={content.sessionExpiredTitle} body={content.sessionExpiredBody} locale={locale} /></div></AppShell>;
  return <AppShell {...shellProps} immersive><div className={styles.page}><LearningSessionView initialSession={sessionResolution.data} /></div></AppShell>;
}
