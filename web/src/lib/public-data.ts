import type { P1RegistrationResult, P1RegistrationWindowResult, SyllabusDetail, SyllabusList } from "./api";

/**
 * Public data that is read both while rendering (lib/api.ts, straight from the
 * API) and again in the browser (lib/browser-api.ts, through same-origin
 * routes). The caller supplies the endpoint, so this file never knows the
 * internal API address.
 */
export type P1RegistrationParams = { fromYear?: number; toYear?: number; phase?: string; q?: string; limit?: number; offset?: number };
export type SyllabusParams = { subject?: string; grade?: number; q?: string; current?: boolean; limit?: number; offset?: number };

export async function fetchP1Registration(endpoint: string, params: P1RegistrationParams = {}): Promise<P1RegistrationResult> {
  const search = new URLSearchParams();
  if (params.fromYear) search.set("fromYear", String(params.fromYear));
  if (params.toYear) search.set("toYear", String(params.toYear));
  if (params.phase) search.set("phase", params.phase);
  if (params.q) search.set("q", params.q);
  search.set("limit", String(params.limit || 500));
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${endpoint}?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as P1RegistrationResult;
  } catch {
    const fromYear = params.fromYear || new Date().getFullYear() - 2;
    const toYear = params.toYear || new Date().getFullYear();
    return { data: [], meta: { fromYear, toYear, phase: params.phase || "", limit: params.limit || 500, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export async function fetchP1RegistrationWindows(endpoint: string, year = new Date().getFullYear()): Promise<P1RegistrationWindowResult> {
  try {
    const response = await fetch(`${endpoint}?year=${year}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as P1RegistrationWindowResult;
  } catch {
    return { data: [], live: { year, livePhase: "" }, meta: { year, count: 0, live: false } };
  }
}

export async function fetchSyllabuses(endpoint: string, params: SyllabusParams = {}): Promise<SyllabusList> {
  const search = new URLSearchParams({ limit: String(params.limit || 100) });
  if (params.subject) search.set("subject", params.subject);
  if (params.grade) search.set("grade", String(params.grade));
  if (params.q) search.set("q", params.q);
  if (params.current === false) search.set("current", "false");
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${endpoint}?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as SyllabusList;
  } catch {
    return { data: [], meta: { limit: params.limit || 100, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export async function fetchSyllabus(endpoint: string, id: string, q = "", grade?: number): Promise<SyllabusDetail | null> {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (grade) params.set("grade", String(grade));
  const search = params.size ? `?${params}` : "";
  try {
    const response = await fetch(`${endpoint}/${encodeURIComponent(id)}${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as SyllabusDetail;
  } catch {
    return null;
  }
}
