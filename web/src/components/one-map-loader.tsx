"use client";

import dynamic from "next/dynamic";
import type { MarkerData } from "./one-map-panel";

export const OneMapPanel = dynamic(() => import("./one-map-panel").then((module) => module.OneMapPanel), {
  ssr: false,
});

export type { MarkerData };
