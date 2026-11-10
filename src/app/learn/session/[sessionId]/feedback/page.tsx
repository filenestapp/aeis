import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { AppShell } from "@/components/app-shell";
import { LearningFeedbackView } from "@/components/learning-feedback";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getLearningFeedbackContent } from "@/lib/learning-feedback-content";
import { resolveLearningFeedback } from "@/lib/learning-data";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { resolveStudentList } from "@/lib/student-data";
import styles from "../session.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getLearningFeedbackContent(locale).feedbackAria, robots: { index: false, follow: false } };
}

function Gate({ title, body, locale }: Readonly<{ title: string; body: string; locale: "zh-SG" | "en-SG" }>) {
  const content = getLearningFeedbackContent(locale);
  return <section className={styles.gate}><span><WarningCircle size={28} weight="duotone" /></span><p className="eyebrow">{content.feedbackAria}</p><h1>{title}</h1><p>{body}</p><Link href={localizedPath(locale, "/learn")}>{content.backToLearning} <ArrowRight size={16} /></Link></section>;
}

export default async function LearningFeedbackPage({ params }: Readonly<{ params: Promise<{ sessionId: string }> }>) {
  const { sessionId } = await params;
  const locale = await getRequestLocale();
  const content = getLearningFeedbackContent(locale);
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return <Gate title={content.signInTitle} body={content.signInBody} locale={locale} />;
  const students = await resolveStudentList();
  const studentData = students.state === "ready" ? students.data : undefined;
  const feedbackResolution = await resolveLearningFeedback(sessionId);
  const shellProps = {
    context: contextResolution.context,
    students: studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus })),
    currentStudentId: feedbackResolution.state === "ready" ? feedbackResolution.data.studentId : studentData?.currentStudentId,
    studentDataUnavailable: students.state === "unavailable",
  };
  if (feedbackResolution.state !== "ready") return <AppShell {...shellProps} immersive><div className={styles.page}><Gate title={content.unavailableTitle} body={content.unavailableBody} locale={locale} /></div></AppShell>;
  return <AppShell {...shellProps} immersive><div className={styles.page}><LearningFeedbackView initialFeedback={feedbackResolution.data} /></div></AppShell>;
}
