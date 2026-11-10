import type { Metadata } from "next";
import { defaultLocale, localizedPath, supportedLocales, type Locale } from "./locale";
import { SITE_URL } from "./site";

type Alternates = NonNullable<Metadata["alternates"]>;

/** Locale-prefixed path without a trailing slash on the home page (`/zh-SG`, not `/zh-SG/`). */
export function canonicalPath(locale: Locale, pathname: string): string {
  const path = localizedPath(locale, pathname);
  return path === `/${locale}/` ? `/${locale}` : path;
}

/** Absolute canonical URL, for JSON-LD `url`/`@id` and the sitemap. */
export function canonicalUrl(locale: Locale, pathname: string): string {
  return `${SITE_URL}${canonicalPath(locale, pathname)}`;
}

/**
 * Canonical + hreflang alternates for a public page.
 *
 * Next merges `metadata.alternates` shallowly, so a page that sets only its own
 * canonical silently drops the layout's hreflang. Build every page's
 * alternates through this helper.
 */
export function localeAlternates(locale: Locale, pathname: string): Alternates {
  const languages: Record<string, string> = {};
  for (const candidate of supportedLocales) languages[candidate] = canonicalPath(candidate, pathname);
  languages["x-default"] = canonicalPath(defaultLocale, pathname);
  return { canonical: canonicalPath(locale, pathname), languages };
}

/**
 * Default 1200×630 share image. A page that sets its own `openGraph` replaces
 * the layout's object wholesale, so it must pass `images` again.
 */
export function defaultShareImages(alt: string) {
  return [{ url: "/assets/og-default.jpg", width: 1200, height: 630, alt }];
}
