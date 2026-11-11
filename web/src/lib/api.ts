import { cache } from "react";
import { API_URL } from "./site";
import type { Locale } from "./locale";

export type School = {
  id: number; slug: string; name: string; level: string; moeSchoolCode?: string;
  planningArea?: string; zone?: string; ownershipType?: string; gender?: string;
  address?: string; postalCode?: string; website?: string;
  phone?: string; email?: string; session?: string; sap?: boolean; autonomous?: boolean;
  gifted?: boolean; integratedProgramme?: boolean; latitude?: number; longitude?: number;
  distanceMeters?: number;
  extra?: Record<string, unknown>;
  cutoffSummary?: CutoffSummary;
};

/** Latest-year admission ranges per posting group / stream, from the API. */
export type CutoffSummary = { academicYear: string; scoreSystem: string; items: { stream: string; low?: number; high: number }[] };

export type Cutoff = { academicYear: string; stage: string; programme: string; stream: string; affiliation: string; scoreSystem: string; scoreLow?: number; scoreHigh?: number; gradeProfile?: string; gpa?: number; intake?: number; rawValue?: string };
export type InstitutionStatistic = { academicYear: number; metric: string; sex: string; value?: number };
export type P1Record = { year: number; phase: string; vacancy?: number; applicants?: number; takenUp?: number; totalVacancy?: number; ballotDetail?: string };
export type P1SchoolRecord = P1Record & { schoolId: number; schoolSlug: string; schoolName: string; planningArea?: string };
export type P1RegistrationResult = { data: P1SchoolRecord[]; meta: { fromYear: number; toYear: number; phase: string; limit: number; offset: number; count: number; total: number } };
export type P1RegistrationWindow = { year: number; phase: string; opensAt: string; closesAt: string; resultsOn?: string };
export type P1RegistrationLiveSnapshot = { year: number; livePhase: string; opensAt?: string; closesAt?: string; totalDays?: number; nextPhase?: string; nextEligible?: string; retrievedAt?: string };
export type P1RegistrationWindowResult = { data: P1RegistrationWindow[]; live: P1RegistrationLiveSnapshot; meta: { year: number; count: number; live: boolean } };
export type P1ParentVolunteer = { schoolId: number; schoolSlug: string; schoolName: string; area: string; details: string; serviceHours?: number };
export type P1ParentVolunteerResult = { data: P1ParentVolunteer[]; meta: { limit: number; offset: number; count: number; total: number } };
export type PSLECutoffRecord = { schoolId: number; schoolSlug: string; schoolName: string; planningArea?: string; year: string; stream: string; affiliation: string; scoreSystem: string; scoreLow?: number; scoreHigh?: number; rawValue?: string };
export type PSLECutoffResult = { data: PSLECutoffRecord[]; meta: { fromYear: number; toYear: number; limit: number; offset: number; count: number; total: number } };
export type CCAOutcome = { year: number; category: string; activity: string; award: string; gender: string; region: string; division: string };
export type CCARanking = { rankingYear: number; level: string; category: string; rank: number; methodologyNote?: string };
export type CurrentCCA = { dataYear: number; schoolSection: string; grouping: string; genericName: string; customizedName: string };
export type SchoolProgramme = { dataYear: number; category: string; domain: string; title: string };
export type NSGEvent = { title: string; sport: string; eventYear?: number; eventDate: string; council: string; relatedDocuments: number };
export type PerformanceInsight = { performanceYear: number; scoreMin?: number; scoreMax?: number; studentsInRange?: number; cohortSize?: number; percentage?: number; top10AvgAl?: number };
export type SchoolDetail = { data: School; cutoffs: Cutoff[]; p1Registration: P1Record[]; ccaOutcomes: CCAOutcome[]; ccaRankings: CCARanking[]; subjects: string[]; currentCCAs: CurrentCCA[]; programmes: SchoolProgramme[]; nsgEvents: NSGEvent[]; performanceInsights: PerformanceInsight[]; institutionStatistics?: InstitutionStatistic[] };
export type SchoolList = { data: School[]; meta: { limit: number; offset: number; count: number; total: number; dataUpdatedAt?: string | null } };
export type ContentKind = "admission" | "news";
export type ContentDocument = {
  id: number;
  kind: ContentKind;
  title: string;
  summary?: string;
  body: string;
  publishedAt: string;
  topics: string[];
  locale: Locale;
  translationStatus: "source" | "machine" | "reviewed" | "stale" | "failed";
};
export type ContentList = { data: ContentDocument[]; meta: { limit: number; offset: number; count: number; total: number } };
export type SyllabusDocument = { id: string; title: string; subject: string; educationLevel: string; versionYear?: number; pageCount: number; chunkCount: number; grades: number[]; programmes: string[]; isCurrent: boolean; collectedAt: string };
export type SyllabusList = { data: SyllabusDocument[]; meta: { limit: number; offset: number; count: number; total: number } };
export type SyllabusChunk = { id: string; chunkIndex: number; heading: string; pageStart: number; pageEnd: number; content: string; tokenCount: number; grades: number[] };
export type SyllabusDetail = { data: SyllabusDocument; chunks: SyllabusChunk[]; meta: { count: number } };
export type CalendarEvent = { id: number; title: string; description?: string; eventStart: string; eventEnd?: string; category?: string; tags: string[]; educationLevels: string[] };
export type QuestionBankOption = { key: string; text: string };
export type QuestionBankSourceLocation = { page: number; bbox?: number[] };
export type QuestionBankAsset = { type: string; url: string; page: number; bbox?: number[] };
export type QuestionBankItem = {
  id: string; grade: number; subject: string; year?: number; paperTitle: string;
  sourceSchool?: string; assessmentType?: string;
  questionNumber: string; questionType: string; stem: string; options: QuestionBankOption[];
  answer?: { text?: string; value?: string | number }; answerText?: string; sourcePages?: string;
  sourceLocations?: QuestionBankSourceLocation[]; assets?: QuestionBankAsset[];
  extractionMethod: string;
};
export type QuestionBankResult = { data: QuestionBankItem[]; meta: { limit: number; offset: number; count: number; total: number; answerCount: number; pendingReview: number } };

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

export async function getP1Registration(params: { fromYear?: number; toYear?: number; phase?: string; q?: string; limit?: number; offset?: number } = {}): Promise<P1RegistrationResult> {
  const search = new URLSearchParams();
  if (params.fromYear) search.set("fromYear", String(params.fromYear));
  if (params.toYear) search.set("toYear", String(params.toYear));
  if (params.phase) search.set("phase", params.phase);
  if (params.q) search.set("q", params.q);
  search.set("limit", String(params.limit || 500));
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${API_URL}/api/v1/p1-registration?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as P1RegistrationResult;
  } catch {
    const fromYear = params.fromYear || new Date().getFullYear() - 2;
    const toYear = params.toYear || new Date().getFullYear();
    return { data: [], meta: { fromYear, toYear, phase: params.phase || "", limit: params.limit || 500, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export async function getP1RegistrationWindows(year = new Date().getFullYear()): Promise<P1RegistrationWindowResult> {
  try {
    const response = await fetch(`${API_URL}/api/v1/p1-registration-windows?year=${year}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as P1RegistrationWindowResult;
  } catch {
    return { data: [], live: { year, livePhase: "" }, meta: { year, count: 0, live: false } };
  }
}

export async function getP1ParentVolunteers(params: { q?: string; area?: string; limit?: number; offset?: number } = {}): Promise<P1ParentVolunteerResult> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.area) search.set("area", params.area);
  search.set("limit", String(params.limit || 100));
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${API_URL}/api/v1/p1-parent-volunteers?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as P1ParentVolunteerResult;
  } catch {
    return { data: [], meta: { limit: params.limit || 100, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export async function getPSLECutoffs(params: { fromYear?: number; toYear?: number; q?: string; limit?: number; offset?: number } = {}): Promise<PSLECutoffResult> {
  const search = new URLSearchParams();
  if (params.fromYear) search.set("fromYear", String(params.fromYear));
  if (params.toYear) search.set("toYear", String(params.toYear));
  if (params.q) search.set("q", params.q);
  search.set("limit", String(params.limit || 500));
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const response = await fetch(`${API_URL}/api/v1/psle-cutoffs?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as PSLECutoffResult;
  } catch {
    const fromYear = params.fromYear || new Date().getFullYear() - 5;
    const toYear = params.toYear || new Date().getFullYear();
    return { data: [], meta: { fromYear, toYear, limit: params.limit || 500, offset: params.offset || 0, count: 0, total: 0 } };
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

export async function getContentList(kind: ContentKind, params: { limit?: number; offset?: number; locale?: Locale } = {}): Promise<ContentList> {
  const search = new URLSearchParams({ kind, limit: String(params.limit || 24) });
  if (params.offset) search.set("offset", String(params.offset));
  if (params.locale) search.set("locale", params.locale);
  try {
    const response = await fetch(`${API_URL}/api/v1/content?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as ContentList;
  } catch {
    return { data: [], meta: { limit: params.limit || 24, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export async function getSyllabuses(params: { subject?: string; grade?: number; q?: string; current?: boolean; limit?: number; offset?: number } = {}): Promise<SyllabusList> {
  const search = new URLSearchParams({ limit: String(params.limit || 100) });
  if (params.subject) search.set("subject", params.subject);
  if (params.grade) search.set("grade", String(params.grade));
  if (params.q) search.set("q", params.q);
  if (params.current === false) search.set("current", "false");
  if (params.offset) search.set("offset", String(params.offset));
  try {
    const baseURL = typeof window === "undefined" ? `${API_URL}/api/v1/syllabuses` : "/api/syllabuses";
    const response = await fetch(`${baseURL}?${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as SyllabusList;
  } catch {
    return { data: [], meta: { limit: params.limit || 100, offset: params.offset || 0, count: 0, total: 0 } };
  }
}

export async function getSyllabus(id: string, q = "", grade?: number): Promise<SyllabusDetail | null> {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (grade) params.set("grade", String(grade));
  const search = params.size ? `?${params}` : "";
  try {
    const baseURL = typeof window === "undefined" ? `${API_URL}/api/v1/syllabuses` : "/api/syllabuses";
    const response = await fetch(`${baseURL}/${encodeURIComponent(id)}${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API ${response.status}`);
    return await response.json() as SyllabusDetail;
  } catch {
    return null;
  }
}

export const getContent = cache(async (id: number, locale?: Locale): Promise<ContentDocument | null> => {
  try {
    const search = locale ? `?locale=${encodeURIComponent(locale)}` : "";
    const response = await fetch(`${API_URL}/api/v1/content/${id}${search}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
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
