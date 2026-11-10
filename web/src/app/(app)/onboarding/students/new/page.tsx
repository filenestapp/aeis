import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudentOnboarding } from "@/components/student-onboarding";
import { resolveStudentList } from "@/lib/student-data";
import { getStudentOnboardingContent } from "@/lib/student-onboarding-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "./onboarding.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getStudentOnboardingContent(locale).pageTitle };
}

export default async function NewStudentPage() {
  const locale = await getRequestLocale();
  const content = getStudentOnboardingContent(locale);
  const resolution = await resolveStudentList();
  if (resolution.state === "unauthenticated") redirect(localizedPath(locale, "/login"));
  if (resolution.state === "unavailable") {
    return <div className={styles.unavailable}><h1>{content.genericError}</h1><a href={localizedPath(locale, "/onboarding/students/new")}>{content.retry}</a></div>;
  }
  const resumeID = resolution.data.onboardingResumeStudentId;
  const initialStudent = resumeID
    ? resolution.data.students.find((student) => student.id === resumeID && student.onboardingStatus === "in_progress")
    : resolution.data.students.find((student) => student.onboardingStatus === "in_progress");
  return <StudentOnboarding initialStudent={initialStudent} atLimit={resolution.data.students.length >= 6} />;
}
