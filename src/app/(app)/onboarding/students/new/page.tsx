import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudentOnboarding } from "@/components/student-onboarding";
import { resolveStudentList } from "@/lib/student-data";
import { studentOnboardingContent as content } from "@/lib/student-onboarding-content.zh-SG";
import styles from "./onboarding.module.css";

export const metadata: Metadata = { title: content.pageTitle };

export default async function NewStudentPage() {
  const resolution = await resolveStudentList();
  if (resolution.state === "unauthenticated") redirect("/login");
  if (resolution.state === "unavailable") {
    return <div className={styles.unavailable}><h1>{content.genericError}</h1><a href="/onboarding/students/new">{content.retry}</a></div>;
  }
  const resumeID = resolution.data.onboardingResumeStudentId;
  const initialStudent = resumeID
    ? resolution.data.students.find((student) => student.id === resumeID && student.onboardingStatus === "in_progress")
    : resolution.data.students.find((student) => student.onboardingStatus === "in_progress");
  return <StudentOnboarding initialStudent={initialStudent} atLimit={resolution.data.students.length >= 2} />;
}
