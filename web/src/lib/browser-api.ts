import { fetchP1Registration, fetchP1RegistrationWindows, fetchSyllabus, fetchSyllabuses, type P1RegistrationParams, type SyllabusParams } from "./public-data";

/** Same-origin reads for client components. Never import lib/api.ts there. */
export const refreshP1Registration = (params?: P1RegistrationParams) => fetchP1Registration("/api/p1-registration", params);
export const refreshP1RegistrationWindows = (year?: number) => fetchP1RegistrationWindows("/api/p1-registration-windows", year);
export const refreshSyllabuses = (params?: SyllabusParams) => fetchSyllabuses("/api/syllabuses", params);
export const refreshSyllabus = (id: string, q?: string, grade?: number) => fetchSyllabus("/api/syllabuses", id, q, grade);
