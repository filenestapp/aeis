import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/auth-contract";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";

export type CurrentFamily = {
  id: string;
  displayName: string;
  isDefaultName: boolean;
  locale: string;
  timezone: string;
  role: "family_owner" | "guardian" | "student" | "educator_guest";
  memberCount: number;
};

export type CurrentContext = {
  user: SessionUser;
  family: CurrentFamily;
};

export type SessionResolution =
  | { state: "authenticated"; context: CurrentContext }
  | { state: "unauthenticated" }
  | { state: "unavailable" };

function isCurrentContext(value: unknown): value is CurrentContext {
  if (!value || typeof value !== "object") return false;
  const candidate = value as { user?: Partial<SessionUser>; family?: Partial<CurrentFamily> };
  return Boolean(
    candidate.user
      && typeof candidate.user.id === "string"
      && typeof candidate.user.email === "string"
      && typeof candidate.user.locale === "string"
      && typeof candidate.user.timezone === "string"
      && candidate.family
      && typeof candidate.family.id === "string"
      && typeof candidate.family.displayName === "string"
      && typeof candidate.family.isDefaultName === "boolean"
      && typeof candidate.family.locale === "string"
      && typeof candidate.family.timezone === "string"
      && typeof candidate.family.role === "string"
      && typeof candidate.family.memberCount === "number",
  );
}

export const resolveCurrentContext = cache(async (): Promise<SessionResolution> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return { state: "unauthenticated" };

  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (response.status === 401) return { state: "unauthenticated" };
    if (!response.ok) return { state: "unavailable" };
    const payload: unknown = await response.json();
    const data = payload && typeof payload === "object" && "data" in payload
      ? (payload as { data?: unknown }).data
      : undefined;
    return isCurrentContext(data)
      ? { state: "authenticated", context: data }
      : { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
});
