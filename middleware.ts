import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  LOCALE_COOKIE,
  localeFromAcceptLanguage,
  type Locale,
} from "@/lib/i18n/locale";

// Dos nombres para la misma app: /entre-hermanos (español) y /fellowship (inglés).
// La dirección que abres decide el idioma al entrar; el selector ES/EN sigue funcionando después.
const APP_NAMES: Record<string, Locale> = { "/entre-hermanos": "es", "/fellowship": "en" };

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const appLocale = APP_NAMES[pathname];
  const isNavigation = !request.headers.get("rsc") && !request.headers.get("next-router-prefetch");
  const forced = appLocale && isNavigation ? appLocale : undefined;

  if (forced) request.cookies.set(LOCALE_COOKIE, forced);

  let response: NextResponse;
  if (pathname === "/fellowship") {
    const url = request.nextUrl.clone();
    url.pathname = "/entre-hermanos";
    response = NextResponse.rewrite(url, { request });
  } else {
    response = NextResponse.next({ request });
  }

  if (forced || !request.cookies.get(LOCALE_COOKIE)) {
    const locale = forced ?? localeFromAcceptLanguage(request.headers.get("accept-language"));
    response.cookies.set(LOCALE_COOKIE, locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|media|images|studio).*)",
  ],
};
