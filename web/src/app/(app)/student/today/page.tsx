import type { Metadata } from "next";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveStudentList } from "@/lib/student-data";
import { resolveStudentGrowth } from "@/lib/growth-data";
import { resolveLearningHome } from "@/lib/learning-data";
import { resolveStudentGoals, resolveStudentPlan } from "@/lib/planning-data";
import { StudentToday } from "@/components/student-today";
import { getStudentTodayContent } from "@/lib/student-today-content";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "./today.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getStudentTodayContent(locale).title };
}

export default async function StudentTodayPage() {
  const content = getStudentTodayContent(await getRequestLocale());
  const context = await resolveCurrentContext();
  if (context.state !== "authenticated") return null;
  const students = await resolveStudentList();
  const studentList = students.state === "ready" ? students.data : undefined;
  const currentStudent = studentList?.students.find((student) => student.id === studentList.currentStudentId) ?? studentList?.students[0];
  if (!currentStudent || currentStudent.onboardingStatus !== "completed") {
    return <section className={styles.empty}><p className="eyebrow">{content.eyebrow}</p><h1>{content.profileRequiredTitle}</h1><p>{content.profileRequiredBody}</p></section>;
  }

  const [growth, learning, goals, plan] = await Promise.all([
    resolveStudentGrowth(currentStudent.id),
    resolveLearningHome(currentStudent.id),
    resolveStudentGoals(currentStudent.id),
    resolveStudentPlan(currentStudent.id),
  ]);
  const growthData = growth.state === "ready" ? growth.data : undefined;
  const learningData = learning.state === "ready" ? learning.data : undefined;
  const goalData = goals.state === "ready" ? goals.data.find((item) => item.state !== "archived" && item.priority === "primary") ?? goals.data[0] : undefined;
  const planData = plan.state === "ready" ? plan.data : null;
  const allUnavailable = !growthData && !learningData && goals.state === "unavailable" && plan.state === "unavailable";
  if (allUnavailable) return <section className={styles.empty}><p className="eyebrow">{content.eyebrow}</p><h1>{content.unavailableTitle}</h1><p>{content.unavailableBody}</p></section>;

  return <StudentToday studentId={currentStudent.id} studentName={currentStudent.displayName} growth={growthData} learning={learningData} goal={goalData} hasPlan={Boolean(planData?.current)} />;
}
