import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";
import { parseGradingAppeals, parseGradingReviews, type GradingAppeal, type GradingReview } from "@/lib/grading-contract";

export const resolveGradingReviews = cache(async (): Promise<{ state: "ready"; data: GradingReview[] } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return { state: "unauthenticated" };
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/grading/reviews`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (response.status === 401) return { state: "unauthenticated" };
    if (response.status === 403) return { state: "unavailable" };
    if (!response.ok) return { state: "unavailable" };
    const data = parseGradingReviews(await response.json());
    return data ? { state: "ready", data } : { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
});

export const resolveGradingAppeals = cache(async (): Promise<{ state: "ready"; data: GradingAppeal[] } | { state: "unauthenticated" } | { state: "unavailable" }> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return { state: "unauthenticated" };
  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/grading/appeals`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (response.status === 401) return { state: "unauthenticated" };
    if (response.status === 403) return { state: "unavailable" };
    if (!response.ok) return { state: "unavailable" };
    const data = parseGradingAppeals(await response.json());
    return data ? { state: "ready", data } : { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
});
