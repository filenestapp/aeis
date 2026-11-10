"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext } from "react";
import { defaultLocale, localeFromPathname, type Locale } from "@/lib/locale";

const LocaleContext = createContext<Locale>(defaultLocale);

export function LocaleProvider({ locale, children }: Readonly<{ locale: Locale; children: React.ReactNode }>) {
  const pathname = usePathname();
  const pathnameLocale = localeFromPathname(pathname);
  return <LocaleContext.Provider value={pathnameLocale || locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}
