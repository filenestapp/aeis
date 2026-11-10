import type { Locale } from "./locale";
import { getSiteContent } from "./site-content";

export const SITE_NAME = "Singapore Education Navigator";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
export const API_URL = (process.env.API_INTERNAL_URL || "http://127.0.0.1:18080").replace(/\/$/, "");

export function getSiteName(locale: Locale): string {
  return getSiteContent(locale).brand;
}
