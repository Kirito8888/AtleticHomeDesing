import { NextResponse } from "next/server";

import { proxyAuth } from "@/auth-proxy";
import { REPORTING_ENDPOINTS, buildCsp, generateNonce } from "@/lib/security/csp";

/** Accesibles sin sesión. Con sesión, `/login`, `/register` y `/reset` redirigen a «Hoy» desde su layout (`(auth)/layout.tsx`). */
const PUBLIC_PATHS = ["/login", "/register", "/reset", "/reclamar", "/offline", "/legal"];

const matches = (pathname: string, list: string[]) => list.some((p) => pathname === p || pathname.startsWith(`${p}/`));

const cspOpts = {
  dev: process.env.NODE_ENV === "development",
  https: process.env.AUTH_URL?.startsWith("https://") ?? false,
};

/**
 * Proxy (antes "middleware" en Next ≤ 15): sin token firmado, a `/login`; y añade la CSP con nonce. Las rutas /api se
 * protegen en cada handler (devuelven 401 en JSON en vez de redirigir). AT13b: **no consulta la base de datos**
 * (`auth-proxy.ts`): la revocación la comprueban el layout de `(app)`, las páginas y las API.
 */
export default proxyAuth((req) => {
  const { pathname, search } = req.nextUrl;
  if (!req.auth && !matches(pathname, PUBLIC_PATHS)) {
    const url = new URL("/login", req.nextUrl);
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname + search);
    return Response.redirect(url);
  }

  // Next lee el nonce de la cabecera CSP de la petición y lo aplica a sus scripts.
  const nonce = generateNonce();
  const csp = buildCsp(nonce, cspOpts);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Reporting-Endpoints", REPORTING_ENDPOINTS);
  return res;
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|figure/).*)"],
};
