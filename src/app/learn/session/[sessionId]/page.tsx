import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { AppShell } from "@/components/app-shell";
import { LearningSessionView } from "@/components/learning-session";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveLearningSession } from "@/lib/learning-data";
import { resolveStudentList } from "@/lib/student-data";
import styles from "./session.module.css";

export const metadata: Metadata = { title: "学习会话｜学习中心", robots: { index: false, follow: false } };

function Gate({ title, body }: Readonly<{ title: string; body: string }>) {
  return <section className={styles.gate}><span><WarningCircle size={28} weight="duotone" /></span><p className="eyebrow">学习会话</p><h1>{title}</h1><p>{body}</p><Link href="/learn">回到学习中心 <ArrowRight size={16} /></Link></section>;
}

export default async function LearningSessionPage({ params }: Readonly<{ params: Promise<{ sessionId: string }> }>) {
  const { sessionId } = await params;
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return <Gate title="请先登录" body="学习会话只保存在家庭私有空间，登录后才能恢复答案和提示状态。" />;
  const students = await resolveStudentList();
  const studentData = students.state === "ready" ? students.data : undefined;
  const sessionResolution = await resolveLearningSession(sessionId);
  const shellProps = {
    context: contextResolution.context,
    students: studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus })),
    currentStudentId: sessionResolution.state === "ready" ? sessionResolution.data.studentId : studentData?.currentStudentId,
    studentDataUnavailable: students.state === "unavailable",
  };
  if (sessionResolution.state !== "ready") return <AppShell {...shellProps} immersive><div className={styles.page}><Gate title="这组题目暂时不可用" body="会话可能已过期，或者暂时无法从学习服务恢复。你的家庭数据没有被公开。" /></div></AppShell>;
  return <AppShell {...shellProps} immersive><div className={styles.page}><LearningSessionView initialSession={sessionResolution.data} /></div></AppShell>;
}
