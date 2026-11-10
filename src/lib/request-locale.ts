import "server-only";

import { headers } from "next/headers";
import { defaultLocale, isLocale, type Locale } from "./locale";

export async function getRequestLocale(): Promise<Locale> {
  const requestHeaders = await headers();
  const rewrittenLocale = requestHeaders.get("x-aeis-locale");
  if (isLocale(rewrittenLocale)) return rewrittenLocale;
  return defaultLocale;
}
