export const supportedLocales = ["zh-SG", "en-SG"] as const;

export type Locale = (typeof supportedLocales)[number];

export const defaultLocale: Locale = "zh-SG";

export function isLocale(value: string | null | undefined): value is Locale {
  return Boolean(value && supportedLocales.includes(value as Locale));
}

export function normalizeLocale(value: string | null | undefined): Locale {
  if (isLocale(value)) return value;
  return defaultLocale;
}

export function localeFromPathname(pathname: string): Locale | undefined {
  const firstSegment = pathname.split("/").filter(Boolean)[0];
  return isLocale(firstSegment) ? firstSegment : undefined;
}

export function withoutLocale(pathname: string): string {
  const locale = localeFromPathname(pathname);
  if (!locale) return pathname || "/";
  const remaining = pathname.slice(locale.length + 1);
  return remaining || "/";
}

export function localizedPath(locale: Locale, pathname: string): string {
  const normalizedPathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `/${locale}${withoutLocale(normalizedPathname)}`;
}
