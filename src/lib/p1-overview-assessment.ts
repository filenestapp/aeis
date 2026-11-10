import type { P1Record } from "./api";

export type P1OverviewLevel = "high" | "medium" | "low" | "insufficient";

export type P1OverviewAssessment = {
  level: P1OverviewLevel;
  averagePressure?: number;
  comparableYears: number;
  years: number[];
};

const comparablePhases = new Set(["1", "2A", "2A(1)", "2A(2)", "2B", "2C", "2C(S)"]);

export function buildP1OverviewAssessment(records: P1Record[]): P1OverviewAssessment {
  const years = [...new Set(records.map((row) => row.year))].sort((a, b) => b - a).slice(0, 3).sort((a, b) => a - b);
  const pressureByYearPhase = new Map<string, number>();
  records.forEach((row) => {
    if (!years.includes(row.year) || !comparablePhases.has(row.phase) || row.applicants === undefined || row.vacancy === undefined || row.vacancy <= 0) return;
    const pressure = row.applicants / row.vacancy;
    const key = `${row.year}:${row.phase}`;
    pressureByYearPhase.set(key, Math.max(pressureByYearPhase.get(key) || 0, pressure));
  });
  const annualPressure = years.map((year) => Math.max(...[...pressureByYearPhase.entries()].filter(([key]) => key.startsWith(`${year}:`)).map(([, value]) => value), 0)).filter((value) => value > 0);
  if (!annualPressure.length) return { level: "insufficient", comparableYears: 0, years };
  const averagePressure = annualPressure.reduce((total, value) => total + value, 0) / annualPressure.length;
  const level: P1OverviewLevel = averagePressure >= 1.5 ? "high" : averagePressure >= 0.8 ? "medium" : "low";
  return { level, averagePressure, comparableYears: annualPressure.length, years };
}
