import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";
import { parseGoals, parsePlan, type DecisionPlan, type EducationGoal } from "@/lib/planning-contract";

async function authenticatedFetch(path: string): Promise<Response | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return undefined;
  try {
    return await fetch(`${API_INTERNAL_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    return undefined;
  }
}

export const resolveStudentGoals = cache(async (studentId: string): Promise<{ state: "ready"; data: EducationGoal[] } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const response = await authenticatedFetch(`/api/v1/students/${encodeURIComponent(studentId)}/goals`);
  if (!response) return { state: "unauthenticated" };
  if (response.status === 401) return { state: "unauthenticated" };
  if (!response.ok) return { state: "unavailable" };
  const goals = parseGoals(await response.json());
  return goals ? { state: "ready", data: goals } : { state: "unavailable" };
});

export const resolveStudentPlan = cache(async (studentId: string): Promise<{ state: "ready"; data: DecisionPlan | null } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const response = await authenticatedFetch(`/api/v1/students/${encodeURIComponent(studentId)}/plan`);
  if (!response) return { state: "unauthenticated" };
  if (response.status === 401) return { state: "unauthenticated" };
  if (!response.ok) return { state: "unavailable" };
  const plan = parsePlan(await response.json());
  return plan === undefined ? { state: "unavailable" } : { state: "ready", data: plan };
});
