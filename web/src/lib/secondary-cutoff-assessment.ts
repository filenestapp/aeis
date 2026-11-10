import type { Cutoff } from "./api";

export type SecondaryCutoffTrend = "tightening" | "stable" | "loosening" | "insufficient";
export type AssessmentConfidence = "high" | "medium" | "low";

export type SecondaryCutoffRange = {
  low: number;
  high: number;
};

export type SecondaryCutoffYear = SecondaryCutoffRange & {
  year: number;
  records: number;
  paths: number;
};

export type SecondaryCutoffAssessment = {
  annual: SecondaryCutoffYear[];
  forecast?: SecondaryCutoffRange;
  observed?: SecondaryCutoffRange;
  trend: SecondaryCutoffTrend;
  trendDelta?: number;
  confidence: AssessmentConfidence;
  comparableYears: number[];
  comparablePaths: number;
  latestDataYear?: number;
  latestComparableYear?: number;
  nextYear?: number;
  excludedRecentYears: number[];
};

type CutoffObservation = SecondaryCutoffRange & {
  year: number;
  records: number;
};

type CutoffSeries = {
  points: CutoffObservation[];
  key: string;
};

const MIN_PSLE_AL = 4;
const MAX_PSLE_AL = 32;
const TREND_THRESHOLD = 0.75;

function finite(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

function observationFromCutoff(cutoff: Cutoff): CutoffObservation | undefined {
  if (cutoff.stage !== "secondary" || !cutoff.scoreSystem.startsWith("PSLE_AL")) return undefined;
  const year = Number(cutoff.academicYear);
  if (!Number.isFinite(year)) return undefined;
  const low = cutoff.scoreLow ?? cutoff.scoreHigh;
  const high = cutoff.scoreHigh ?? cutoff.scoreLow;
  if (!finite(low) || !finite(high)) return undefined;
  return {
    year,
    low: Math.min(low, high),
    high: Math.max(low, high),
    records: 1,
  };
}

function seriesKey(cutoff: Cutoff): string {
  return [cutoff.stream || cutoff.programme || "unknown", cutoff.affiliation || "all", cutoff.scoreSystem].join("|");
}

function buildSeries(cutoffs: Cutoff[]): CutoffSeries[] {
  const grouped = new Map<string, Map<number, CutoffObservation>>();
  cutoffs.forEach((cutoff) => {
    const observation = observationFromCutoff(cutoff);
    if (!observation) return;
    const key = seriesKey(cutoff);
    const byYear = grouped.get(key) || new Map<number, CutoffObservation>();
    const previous = byYear.get(observation.year);
    byYear.set(observation.year, previous ? {
      year: observation.year,
      low: Math.min(previous.low, observation.low),
      high: Math.max(previous.high, observation.high),
      records: previous.records + observation.records,
    } : observation);
    grouped.set(key, byYear);
  });

  return [...grouped.entries()].map(([key, byYear]) => ({
    key,
    points: [...byYear.values()].sort((a, b) => a.year - b.year),
  }));
}

function midpoint(range: SecondaryCutoffRange): number {
  return (range.low + range.high) / 2;
}

function median(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function clampAL(value: number): number {
  return Math.max(MIN_PSLE_AL, Math.min(MAX_PSLE_AL, value));
}

function forecastSeries(points: CutoffObservation[]): SecondaryCutoffRange | undefined {
  if (points.length < 2) return undefined;
  const first = points[0];
  const last = points[points.length - 1];
  const yearSpan = last.year - first.year;
  if (yearSpan <= 0) return undefined;
  const lowSlope = (last.low - first.low) / yearSpan;
  const highSlope = (last.high - first.high) / yearSpan;
  const low = clampAL(last.low + lowSlope);
  const high = clampAL(last.high + highSlope);
  return { low: Math.min(low, high), high: Math.max(low, high) };
}

export function buildSecondaryCutoffAssessment(cutoffs: Cutoff[]): SecondaryCutoffAssessment | undefined {
  const usableRows = cutoffs.filter((cutoff) => observationFromCutoff(cutoff));
  if (!usableRows.length) return undefined;

  const allYears = [...new Set(usableRows.map((cutoff) => Number(cutoff.academicYear)))]
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const latestDataYear = allYears.at(-1);
  const series = buildSeries(usableRows);
  const candidates = series
    .map((item) => ({ ...item, points: item.points.slice(-3) }))
    .filter((item) => item.points.length >= 2);
  const latestComparableYear = candidates.length ? Math.max(...candidates.map((item) => item.points.at(-1)?.year || 0)) : undefined;
  const activeSeries = candidates.filter((item) => item.points.at(-1)?.year === latestComparableYear);
  const comparableYears = [...new Set(activeSeries.flatMap((item) => item.points.map((point) => point.year)))].sort((a, b) => a - b);
  const annualMap = new Map<number, SecondaryCutoffYear>();

  activeSeries.forEach((item) => item.points.forEach((point) => {
    const existing = annualMap.get(point.year);
    annualMap.set(point.year, existing ? {
      year: point.year,
      low: Math.min(existing.low, point.low),
      high: Math.max(existing.high, point.high),
      records: existing.records + point.records,
      paths: existing.paths + 1,
    } : {
      year: point.year,
      low: point.low,
      high: point.high,
      records: point.records,
      paths: 1,
    });
  }));

  const annual = [...annualMap.values()].sort((a, b) => a.year - b.year);
  const forecasts = activeSeries.map((item) => forecastSeries(item.points)).filter((range): range is SecondaryCutoffRange => Boolean(range));
  const forecast = forecasts.length ? {
    low: Math.min(...forecasts.map((range) => range.low)),
    high: Math.max(...forecasts.map((range) => range.high)),
  } : undefined;
  const observed = annual.length ? {
    low: Math.min(...annual.map((row) => row.low)),
    high: Math.max(...annual.map((row) => row.high)),
  } : undefined;
  const trendDelta = median(activeSeries.map((item) => {
    const first = item.points[0];
    const last = item.points.at(-1) || first;
    return midpoint(last) - midpoint(first);
  }));
  const trend: SecondaryCutoffTrend = trendDelta === undefined
    ? "insufficient"
    : trendDelta <= -TREND_THRESHOLD
      ? "tightening"
      : trendDelta >= TREND_THRESHOLD
        ? "loosening"
        : "stable";
  const maxSeriesPoints = Math.max(0, ...activeSeries.map((item) => item.points.length));
  const confidence: AssessmentConfidence = activeSeries.length && maxSeriesPoints >= 3 && comparableYears.length >= 3
    ? "high"
    : activeSeries.length
      ? "medium"
      : "low";
  const excludedRecentYears = allYears.filter((year) => !comparableYears.includes(year));

  return {
    annual,
    forecast,
    observed,
    trend,
    trendDelta,
    confidence,
    comparableYears,
    comparablePaths: activeSeries.length,
    latestDataYear,
    latestComparableYear,
    nextYear: latestComparableYear === undefined ? undefined : latestComparableYear + 1,
    excludedRecentYears,
  };
}
