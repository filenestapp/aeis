import type { Metadata } from "next";
import { FamilyCollaboration } from "@/components/family-collaboration";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getFamilyContent } from "@/lib/family-content";
import { getRequestLocale } from "@/lib/request-locale";
import { resolveStudentList } from "@/lib/student-data";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getFamilyContent(locale).title };
}

export default async function FamilyAccountPage() {
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return null;
  const studentResolution = await resolveStudentList();
  const students = studentResolution.state === "ready" ? studentResolution.data.students : [];
  return <FamilyCollaboration
    initialFamily={{
      id: contextResolution.context.family.id,
      displayName: contextResolution.context.family.displayName,
      isDefaultName: contextResolution.context.family.isDefaultName,
      role: contextResolution.context.family.role,
      memberCount: contextResolution.context.family.memberCount,
    }}
    initialStudents={students.map(({ id, displayName }) => ({ id, displayName }))}
  />;
}
