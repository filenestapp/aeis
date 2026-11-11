"use client";

import { useEffect } from "react";
import { track, type AnalyticsEvent } from "@/lib/analytics";

/** Fires one analytics event when a server-rendered page mounts. */
export function TrackEvent({ event, params }: Readonly<{ event: AnalyticsEvent; params?: Record<string, string | number> }>) {
  const key = JSON.stringify(params ?? {});
  useEffect(() => {
    track(event, JSON.parse(key) as Record<string, string | number>);
  }, [event, key]);
  return null;
}
