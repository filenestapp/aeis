"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { fullPageLoad, isTrackedPath, trackersLoaded, untrackedLinkTarget } from "@/lib/analytics-boundary";

/**
 * Whether analytics may load in this document. Turns false for good as soon as
 * the document shows an untracked page or a signed-in visitor, so that "back"
 * can never return to a private page inside a document with a recorder in it.
 * A full page load starts again.
 */
export function useDocumentTracked(signedIn: boolean): boolean {
  const allowed = isTrackedPath(usePathname()) && !signedIn;
  const [tracked, setTracked] = useState(allowed);
  if (tracked && !allowed) setTracked(false);
  return tracked && allowed;
}

/**
 * Keeps private pages out of any document in which a tracker is running.
 * Links and back/forward are turned into full page loads before the router
 * (or the trackers, which watch the address) see them. If a private page is
 * reached some other way, it is not rendered and the page reloads.
 */
export function AnalyticsBoundary({ signedIn, children }: Readonly<{ signedIn: boolean; children: ReactNode }>) {
  const allowed = isTrackedPath(usePathname()) && !signedIn;
  const blocked = !allowed && trackersLoaded();

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = trackersLoaded() ? untrackedLinkTarget(event) : undefined;
      if (!target) return;
      event.preventDefault();
      fullPageLoad.to(target);
    };
    const onPopState = (event: PopStateEvent) => {
      if (!trackersLoaded() || isTrackedPath(window.location.pathname)) return;
      event.stopImmediatePropagation();
      fullPageLoad.again();
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState, true);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (blocked) fullPageLoad.again();
  }, [blocked]);

  return blocked ? null : children;
}
