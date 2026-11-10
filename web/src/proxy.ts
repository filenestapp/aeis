import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, isLocale, localeFromPathname, withoutLocale } from "@/lib/locale";

const LOCALE_HEADER = "x-aeis-locale";

export function proxy(request: NextRequest) {
  const localeInPath = localeFromPathname(request.nextUrl.pathname);
  const requestHeaders = new Headers(request.headers);

  if (!localeInPath) {
    // Locale selection is explicit: render unprefixed paths in the default
    // locale without detecting or redirecting. The exception is Next replaying
    // our own rewrite: when the rewrite host differs from the server's bound
    // host (always the case behind a reverse proxy), Next fetches the
    // unprefixed destination as a second request that passes through this
    // proxy again, carrying the header set on the first hop. Keep that locale.
    const inherited = request.headers.get(LOCALE_HEADER);
    requestHeaders.set(LOCALE_HEADER, isLocale(inherited) ? inherited : defaultLocale);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const rewriteURL = request.nextUrl.clone();
  rewriteURL.pathname = withoutLocale(request.nextUrl.pathname);
  requestHeaders.set(LOCALE_HEADER, localeInPath);
  return NextResponse.rewrite(rewriteURL, { request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|assets|favicon.ico|robots.txt|sitemap.xml|llms.txt|manifest.webmanifest).*)"],
};
