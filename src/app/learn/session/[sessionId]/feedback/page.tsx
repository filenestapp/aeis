import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { AppShell } from "@/components/app-shell";
import { LearningFeedbackView } from "@/components/learning-feedback";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveLearningFeedback } from "@/lib/learning-data";
import { resolveStudentList } from "@/lib/student-data";
import styles from "../session.module.css";

export const metadata: Metadata = { title: "AI 批改反馈｜学习中心", robots: { index: false, follow: false } };

function Gate({ title, body }: Readonly<{ title: string; body: string }>) {
  return <section className={styles.gate}><span><WarningCircle size={28} weight="duotone" /></span><p className="eyebrow">AI 批改反馈</p><h1>{title}</h1><p>{body}</p><Link href="/learn">回到学习中心 <ArrowRight size={16} /></Link></section>;
}

export default async function LearningFeedbackPage({ params }: Readonly<{ params: Promise<{ sessionId: string }> }>) {
  const { sessionId } = await params;
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return <Gate title="请先登录" body="评分证据、错因和复核记录只保存在家庭私有空间。" />;
  const students = await resolveStudentList();
  const studentData = students.state === "ready" ? students.data : undefined;
  const feedbackResolution = await resolveLearningFeedback(sessionId);
  const shellProps = {
    context: contextResolution.context,
    students: studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus })),
    currentStudentId: feedbackResolution.state === "ready" ? feedbackResolution.data.studentId : studentData?.currentStudentId,
    studentDataUnavailable: students.state === "unavailable",
  };
  if (feedbackResolution.state !== "ready") return <AppShell {...shellProps} immersive><div className={styles.page}><Gate title="反馈暂时不可用" body="学习会话可能还没有评分结果，或者反馈服务暂时不可用。原始答案不会被公开。" /></div></AppShell>;
  return <AppShell {...shellProps} immersive><div className={styles.page}><LearningFeedbackView initialFeedback={feedbackResolution.data} /></div></AppShell>;
}
