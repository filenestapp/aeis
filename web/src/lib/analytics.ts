/**
 * Funnel events for Google Analytics 4 and Microsoft Clarity. Both scripts
 * load only after the visitor accepts analytics cookies (see
 * components/analytics.tsx); before that, and when no IDs are configured,
 * track() does nothing.
 */
export type AnalyticsEvent =
  | "school_search"
  | "school_view"
  | "compare_add"
  | "compare_view"
  | "school_follow"
  | "sign_in_start"
  | "sign_up_complete";

type Params = Record<string, string | number | boolean | undefined>;

type AnalyticsWindow = Window & {
  gtag?: (command: "event", name: string, params?: Params) => void;
  clarity?: (command: "event" | "set", ...args: string[]) => void;
};

export const ANALYTICS_CONSENT_KEY = "bestschool-analytics-consent";

export function track(event: AnalyticsEvent, params: Params = {}) {
  if (typeof window === "undefined") return;
  const target = window as AnalyticsWindow;
  try {
    target.gtag?.("event", event, params);
    target.clarity?.("event", event);
  } catch {
    // Analytics must never break the page.
  }
}
