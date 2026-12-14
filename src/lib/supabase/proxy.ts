import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { supabaseEnv } from "./env";

const signInPages = ["/sign-in", "/sign-up"];

export function isPublicPath(pathname: string) {
  return signInPages.includes(pathname) || pathname === "/auth/confirm";
}

// Refreshes the session cookie, sends signed-out visitors to sign-in, and
// sends signed-in people away from the sign-in pages.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Headers that keep a response carrying auth cookies out of shared caches.
  let cacheHeaders: Record<string, string> = {};
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        cacheHeaders = { ...cacheHeaders, ...headers };
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  // Nothing may run between creating the client and this call, or sessions
  // can be dropped at random.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  if (!signedIn && !isPublicPath(pathname)) {
    return redirectTo(request, "/sign-in", response, cacheHeaders);
  }
  if (signedIn && signInPages.includes(pathname)) {
    return redirectTo(request, "/", response, cacheHeaders);
  }
  return response;
}

function redirectTo(
  request: NextRequest,
  pathname: string,
  carrying: NextResponse,
  headers: Record<string, string>,
) {
  const target = request.nextUrl.clone();
  target.pathname = pathname;
  target.search = "";
  const redirect = NextResponse.redirect(target);
  carrying.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  Object.entries(headers).forEach(([name, value]) => redirect.headers.set(name, value));
  return redirect;
}
