import { withoutLocale } from "./locale";

/**
 * Google Analytics and Microsoft Clarity may run only on these public pages,
 * and only for visitors who are not signed in. Everything else (login,
 * registration, email links with tokens, onboarding, family and learning
 * pages, and any route added later) is excluded unless it is listed here.
 * /learn is left out because it shows private data once someone signs in.
 */
const TRACKED_ROUTES = [
  "/schools", "/compare", "/guides", "/articles", "/assistant", "/calendar",
  "/knowledge", "/methodology", "/news", "/pathways", "/privacy", "/terms",
];

export function isTrackedPath(pathname: string): boolean {
  const path = withoutLocale(pathname).replace(/\/+$/, "") || "/";
  return path === "/" || TRACKED_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}

/** Neither script can be unloaded, so once present they stay until the page is replaced. */
export function trackersLoaded(): boolean {
  return typeof window !== "undefined" && ("clarity" in window || "gtag" in window);
}

/** The full URL to load when this click would take a tracked page to an untracked one. */
export function untrackedLinkTarget(event: MouseEvent): string | undefined {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return undefined;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link?.href || link.hasAttribute("download") || (link.target && link.target !== "_self")) return undefined;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || isTrackedPath(url.pathname)) return undefined;
  return url.href;
}

/** Page loads, kept in one place so that tests can observe them. */
export const fullPageLoad = {
  to: (url: string) => window.location.assign(url),
  again: () => window.location.reload(),
};
