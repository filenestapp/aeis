import type { CutoffSummary } from "./api";
import type { Locale } from "./locale";

function formatScore(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
}

function formatRange(low: number | undefined, high: number) {
  return low === undefined || low === high ? formatScore(high) : `${formatScore(low)}–${formatScore(high)}`;
}

const scaleLabels: Record<string, string> = { PSLE_AL: "PSLE AL", L1R5: "L1R5" };

/** Scale label for a summary, e.g. "2026 PSLE AL". */
export function cutoffSummaryScale(summary: CutoffSummary) {
  return `${summary.academicYear} ${scaleLabels[summary.scoreSystem] ?? summary.scoreSystem}`;
}

/** One labelled range per posting group or stream, e.g. ["PG3 6–9", "PG2 21"]. */
export function cutoffSummaryLines(summary: CutoffSummary) {
  return summary.items.map((item) => `${item.stream} ${formatRange(item.low, item.high)}`);
}

/** Ranges labelled by posting group or stream, e.g. "PG3 6–9 · PG2 21 · PG1 25–26". */
export function cutoffSummaryRanges(summary: CutoffSummary) {
  return cutoffSummaryLines(summary).join(" · ");
}

/** One-line reference with its basis, e.g. "2026 PSLE AL · PG3 6–9 · PG2 21". */
export function formatCutoffSummary(summary: CutoffSummary) {
  return `${cutoffSummaryScale(summary)} · ${cutoffSummaryRanges(summary)}`;
}

export function cutoffSummaryNote(locale: Locale) {
  return locale === "en-SG"
    ? "Lowest–highest scores of the general intake; a lower AL or L1R5 is harder to get in."
    : "一般学生（非附属）入学的最低–最高分；AL 与 L1R5 都是越小越难进。";
}
