export type ProfileField = {
  key: string;
  status: "known" | "unknown" | "not_applicable";
  value?: unknown;
  source: string;
  visibility: string;
  confidence: string;
  confirmedAt?: string;
  version: number;
  recordedAt: string;
};

export type StudentProfile = {
  id: string;
  familyId: string;
  displayName: string;
  currentStage?: "p5" | "p6" | "secondary_1_2" | "other";
  status: "active" | "archived";
  onboardingStatus: "in_progress" | "completed";
  onboardingStep: number;
  profileVersion: number;
  completeness: {
    completedGroups: number;
    totalGroups: number;
    percent: number;
  };
  fields: Record<string, ProfileField>;
  createdAt: string;
  updatedAt: string;
};

export type StudentList = {
  students: StudentProfile[];
  currentStudentId?: string;
  onboardingResumeStudentId?: string;
};

export type FieldPatch = {
  key: string;
  status: "known" | "unknown" | "not_applicable";
  value?: string | number;
};

export function isStudentProfile(value: unknown): value is StudentProfile {
  if (!value || typeof value !== "object") return false;
  const student = value as Partial<StudentProfile>;
  return typeof student.id === "string"
    && typeof student.familyId === "string"
    && typeof student.displayName === "string"
    && typeof student.onboardingStep === "number"
    && typeof student.profileVersion === "number"
    && Boolean(student.fields && typeof student.fields === "object")
    && Boolean(student.completeness && typeof student.completeness.percent === "number");
}

export function isStudentList(value: unknown): value is StudentList {
  if (!value || typeof value !== "object") return false;
  const list = value as Partial<StudentList>;
  return Array.isArray(list.students) && list.students.every(isStudentProfile);
}
