import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";
import { parseLearningFeedback, parseLearningHome, parseLearningSession, type LearningFeedback, type LearningHome, type LearningSession } from "@/lib/learning-contract";

async function authenticatedFetch(path: string): Promise<Response | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return undefined;
  try {
    return await fetch(`${API_INTERNAL_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  } catch {
    return undefined;
  }
}

export const resolveLearningHome = cache(async (studentId: string): Promise<{ state: "ready"; data: LearningHome } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const response = await authenticatedFetch(`/api/v1/students/${encodeURIComponent(studentId)}/learning`);
  if (!response) return { state: "unauthenticated" };
  if (response.status === 401) return { state: "unauthenticated" };
  if (!response.ok) return { state: "unavailable" };
  const data = parseLearningHome(await response.json());
  return data ? { state: "ready", data } : { state: "unavailable" };
});

export const resolveLearningSession = cache(async (sessionId: string): Promise<{ state: "ready"; data: LearningSession } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const response = await authenticatedFetch(`/api/v1/learning/sessions/${encodeURIComponent(sessionId)}`);
  if (!response) return { state: "unauthenticated" };
  if (response.status === 401) return { state: "unauthenticated" };
  if (!response.ok) return { state: "unavailable" };
  const data = parseLearningSession(await response.json());
  return data ? { state: "ready", data } : { state: "unavailable" };
});

export const resolveLearningFeedback = cache(async (sessionId: string): Promise<{ state: "ready"; data: LearningFeedback } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const response = await authenticatedFetch(`/api/v1/learning/sessions/${encodeURIComponent(sessionId)}/feedback`);
  if (!response) return { state: "unauthenticated" };
  if (response.status === 401) return { state: "unauthenticated" };
  if (!response.ok) return { state: "unavailable" };
  const data = parseLearningFeedback(await response.json());
  return data ? { state: "ready", data } : { state: "unavailable" };
});
