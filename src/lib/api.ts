import { cache } from "react";
import { API_URL } from "./site";

export type School = {
  id: number; slug: string; name: string; level: string; moeSchoolCode?: string;
  planningArea?: string; zone?: string; ownershipType?: string; gender?: string;
  address?: string; postalCode?: string; website?: string;
  phone?: string; email?: string; session?: string; sap?: boolean; autonomous?: boolean;
  gifted?: boolean; integratedProgramme?: boolean; latitude?: number; longitude?: number;
  extra?: Record<string, unknown>;
  latestCutoff?: number; latestCutoffYear?: string;
};

export type Cutoff = { academicYear: string; stage: string; programme: string; stream: string; affiliation: string; scoreSystem: string; scoreLow?: number; scoreHigh?: number; gradeProfile?: string; gpa?: number; intake?: number; rawValue?: string };
export type InstitutionStatistic = { academicYear: number; metric: string; sex: string; value?: number };
export type P1Record = { year: number; phase: string; vacancy?: number; applicants?: number; takenUp?: number; totalVacancy?: number; ballotDetail?: string };
export type CCAOutcome = { year: number; category: string; activity: string; award: string; gender: string; region: string; division: string };
export type CCARanking = { rankingYear: number; level: string; category: string; rank: number; methodologyNote?: string };
export type CurrentCCA = { dataYear: number; schoolSection: string; grouping: string; genericName: string; customizedName: string };
export type SchoolProgramme = { dataYear: number; category: string; domain: string; title: string };
export type NSGEvent = { title: string; sport: string; eventYear?: number; eventDate: string; council: string; relatedDocuments: number };
export type PerformanceInsight = { performanceYear: number; scoreMin?: number; scoreMax?: number; studentsInRange?: number; cohortSize?: number; percentage?: number; top10AvgAl?: number };
export type SchoolDetail = { data: School; cutoffs: Cutoff[]; p1Registration: P1Record[]; ccaOutcomes: CCAOutcome[]; ccaRankings: CCARanking[]; subjects: string[]; currentCCAs: CurrentCCA[]; programmes: SchoolProgramme[]; nsgEvents: NSGEvent[]; performanceInsights: PerformanceInsight[]; institutionStatistics?: InstitutionStatistic[] };
export type SchoolList = { data: School[]; meta: { limit: number; offset: number; count: number; total: number } };
export type ContentKind = "admission" | "news";
export type ContentDocument = { id: number; kind: ContentKind; title: string; summary?: string; body: string; publishedAt: string; topics: string[] };
export type ContentList = { data: ContentDocument[]; meta: { limit: number; offset: number; count: number; total: number } };
export type CalendarEvent = { id: number; title: string; description?: string; eventStart: string; eventEnd?: string; category?: string; tags: string[]; educationLevels: string[] };

const fallbackSchools: School[] = [
  { id: 1, slug: "ai-tong", name: "Ai Tong School", level: "primary", planningArea: "Bishan", ownershipType: "Government-Aided School", postalCode: "579646" },
  { id: 2, slug: "marymount-convent", name: "Marymount Convent School", level: "primary", planningArea: "Toa Payoh", ownershipType: "Government-Aided School", postalCode: "297753" },
  { id: 3, slug: "chij-primary-toa-payoh", name: "CHIJ Primary (Toa Payoh)", level: "primary", planningArea: "Toa Payoh", ownershipType: "Government-Aided School", postalCode: "319765" },
];

export async function getSchools(params: { level?: string; q?: string; limit?: number; offset?: number } = {}): Promise<School[]> {
	const result = await getSchoolList(params);
	return result.data;
}

export async function getSchoolList(params: { level?: string; q?: string; limit?: number; offset?: number } = {}): Promise<SchoolList> {
  const search = new URLSearchParams();
  if (params.level) search.set("level", params.level);
  if (params.q) search.set("q", params.q);
  search.set("limit", String(params.limit || 24));
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${API_URL}/api/v1/schools?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    const body = await response.json();
    return body;
  } catch {
    const data = params.offset ? [] : params.level && params.level !== "primary" ? [] : fallbackSchools;
    return { data, meta: { limit: params.limit || 24, offset: params.offset || 0, count: data.length, total: data.length } };
  }
}

export const getSchool = cache(async (slug: string): Promise<SchoolDetail | null> => {
  try {
    const response = await fetch(`${API_URL}/api/v1/schools/${encodeURIComponent(slug)}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API ${response.status}`);
    const body = await response.json() as SchoolDetail;
    return {
      ...body,
      performanceInsights: Array.isArray(body.performanceInsights) ? body.performanceInsights : [],
      institutionStatistics: Array.isArray(body.institutionStatistics) ? body.institutionStatistics : [],
    };
  } catch {
    const school = fallbackSchools.find((item) => item.slug === slug);
    return school ? { data: school, cutoffs: [], p1Registration: [], ccaOutcomes: [], ccaRankings: [], subjects: [], currentCCAs: [], programmes: [], nsgEvents: [], performanceInsights: [], institutionStatistics: [] } : null;
  }
});

export async function getContentList(kind: ContentKind, params: { limit?: number; offset?: number } = {}): Promise<ContentList> {
  const search = new URLSearchParams({ kind, limit: String(params.limit || 24) });
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${API_URL}/api/v1/content?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as ContentList;
  } catch {
    return { data: [], meta: { limit: params.limit || 24, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export const getContent = cache(async (id: number): Promise<ContentDocument | null> => {
  try {
    const response = await fetch(`${API_URL}/api/v1/content/${id}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API ${response.status}`);
    return (await response.json() as { data: ContentDocument }).data;
  } catch {
    return null;
  }
});

export async function getCalendar(year: number): Promise<CalendarEvent[]> {
  try {
    const response = await fetch(`${API_URL}/api/v1/calendar?year=${year}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return (await response.json() as { data: CalendarEvent[] }).data;
  } catch {
    return [];
  }
}
