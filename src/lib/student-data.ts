import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";
import { isStudentList, type StudentList } from "@/lib/student-contract";

export type StudentListResolution =
  | { state: "ready"; data: StudentList }
  | { state: "unauthenticated" }
  | { state: "unavailable" };

export const resolveStudentList = cache(async (): Promise<StudentListResolution> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return { state: "unauthenticated" };
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/students`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (response.status === 401) return { state: "unauthenticated" };
    if (!response.ok) return { state: "unavailable" };
    const payload: unknown = await response.json();
    const data = payload && typeof payload === "object" && "data" in payload
      ? (payload as { data?: unknown }).data
      : undefined;
    return isStudentList(data) ? { state: "ready", data } : { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
});
