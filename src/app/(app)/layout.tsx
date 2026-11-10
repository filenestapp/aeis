import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getAppShellContent } from "@/lib/app-shell-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { resolveStudentList } from "@/lib/student-data";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default async function ProtectedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getRequestLocale();
  const content = getAppShellContent(locale);
  const resolution = await resolveCurrentContext();
  if (resolution.state === "unauthenticated") redirect(localizedPath(locale, "/login"));
  if (resolution.state === "unavailable") {
    return <main className="private-service-state">
      <section>
        <p className="eyebrow">{content.brand}</p>
        <h1>{content.unavailableTitle}</h1>
        <p>{content.unavailableBody}</p>
        <div><Link href={localizedPath(locale, "/plan")}>{content.retry}</Link><Link href={localizedPath(locale, "/login")}>{content.returnToLogin}</Link></div>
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
