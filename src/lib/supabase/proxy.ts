import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { supabaseEnv } from "./env";
import { timedFetch } from "./timed-fetch";

// Pages for people who are not signed in: a signed-in person is sent to Home.
const signedOutPages = ["/sign-in", "/sign-up", "/welcome"];

export function isPublicPath(pathname: string) {
  return signedOutPages.includes(pathname) || pathname === "/auth/confirm";
}

// Refreshes the session cookie, shows signed-out visitors the landing page at
// the home address and sends them to sign-in from every other app page, and
// sends signed-in people away from the signed-out pages.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Headers that keep a response carrying auth cookies out of shared caches.
  let cacheHeaders: Record<string, string> = {};
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    global: { fetch: timedFetch() },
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
  const { data, unreachable } = await supabase.auth.getClaims().then(
    (answer) => ({ data: answer.data, unreachable: isAuthRetryableFetchError(answer.error) }),
    () => ({ data: null, unreachable: true }),
  );
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  // Sign-in could not be checked because the service did not answer. That is
  // not the same as signed out: the page says it could not load, with a way to
  // retry, at the same address.
  if (unreachable && !signedOutPages.includes(pathname) && pathname !== "/auth/confirm") {
    return uncached(rewriteTo(request, "/unreachable", response, cacheHeaders));
  }

  if (pathname === "/" && !signedIn) {
    return uncached(rewriteTo(request, "/welcome", response, cacheHeaders));
  }
  if (pathname === "/" || (pathname === "/welcome" && !signedIn)) {
    return uncached(response);
  }
  if (!signedIn && !isPublicPath(pathname)) {
    return redirectTo(request, "/sign-in", response, cacheHeaders);
  }
  if (signedIn && signedOutPages.includes(pathname)) {
    return redirectTo(request, "/", response, cacheHeaders);
  }
  return response;
}

/**
 * The home address is Home for a writer and the landing page for anyone else,
 * so no cache may keep either answer, nor the landing page itself.
 */
function uncached(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

/** Serves another page at the same address, keeping refreshed cookies and headers. */
function rewriteTo(
  request: NextRequest,
  pathname: string,
  carrying: NextResponse,
  headers: Record<string, string>,
) {
  const target = request.nextUrl.clone();
  target.pathname = pathname;
  const rewrite = NextResponse.rewrite(target, { request });
  carrying.cookies.getAll().forEach((cookie) => rewrite.cookies.set(cookie));
  Object.entries(headers).forEach(([name, value]) => rewrite.headers.set(name, value));
  return rewrite;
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
