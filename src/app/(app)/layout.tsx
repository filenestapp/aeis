import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { resolveCurrentContext } from "@/lib/auth-session";
import { appShellContent as content } from "@/lib/app-shell-content.zh-SG";
import { resolveStudentList } from "@/lib/student-data";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default async function ProtectedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const resolution = await resolveCurrentContext();
  if (resolution.state === "unauthenticated") redirect("/login");
  if (resolution.state === "unavailable") {
    return <main className="private-service-state">
      <section>
        <p className="eyebrow">{content.brand}</p>
        <h1>{content.unavailableTitle}</h1>
        <p>{content.unavailableBody}</p>
        <div><Link href="/plan">{content.retry}</Link><Link href="/login">{content.returnToLogin}</Link></div>
      </section>
    </main>;
  }
  const studentResolution = await resolveStudentList();
  const studentData = studentResolution.state === "ready" ? studentResolution.data : undefined;
  return <AppShell
    context={resolution.context}
    students={studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus }))}
    currentStudentId={studentData?.currentStudentId}
    studentDataUnavailable={studentResolution.state === "unavailable"}
  >{children}</AppShell>;
}
