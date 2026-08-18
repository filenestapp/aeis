import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";
import { parseGrowth, type StudentGrowth } from "@/lib/growth-contract";

export const resolveStudentGrowth = cache(async (studentId: string): Promise<
  { state: "ready"; data: StudentGrowth } | { state: "unauthenticated" } | { state: "unavailable" }
> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return { state: "unauthenticated" };
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/students/${encodeURIComponent(studentId)}/growth`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    if (response.status === 401) return { state: "unauthenticated" };
    if (!response.ok) return { state: "unavailable" };
    const growth = parseGrowth(await response.json());
    return growth ? { state: "ready", data: growth } : { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
});
