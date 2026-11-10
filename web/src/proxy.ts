import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, localeFromPathname, withoutLocale } from "@/lib/locale";

export function proxy(request: NextRequest) {
  const localeInPath = localeFromPathname(request.nextUrl.pathname);
  // Locale selection is explicit: use the URL prefix when present, otherwise
  // render the default locale in place without detecting or redirecting.
  const locale = localeInPath || defaultLocale;

  if (!localeInPath) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-aeis-locale", locale);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const rewriteURL = request.nextUrl.clone();
  rewriteURL.pathname = withoutLocale(request.nextUrl.pathname);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-aeis-locale", locale);
  return NextResponse.rewrite(rewriteURL, { request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|assets|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest).*)"],
};
