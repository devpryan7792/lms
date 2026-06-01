/**
 * Next.js middleware — protects authenticated routes by checking the
 * httpOnly `lms-token` cookie. Per AGENTS.md "Auth Rules", we do NOT
 * call the backend on every request — the cookie's presence is enough
 * here; the backend validates the JWT on each API call.
 *
 * Matcher scope: `/dashboard`, `/learn`, `/instructor`, `/admin`,
 * `/account`. Everything else is public (marketing, /auth/*, etc.).
 *
 * Future PRs will add role-based gating (instructor / admin) at the
 * layout level since `groups` are inside the JWT — middleware would
 * need to decode the token (Edge runtime can't reach the backend JWKS
 * cheaply per request, so we defer enforcement to the per-page layout).
 */
import { NextResponse, type NextRequest } from 'next/server';

const AUTH_COOKIE = 'lms-token';

export function middleware(req: NextRequest) {
  const token = req.cookies.get(AUTH_COOKIE)?.value;
  if (token) return NextResponse.next();

  const loginUrl = new URL('/auth/login', req.url);
  loginUrl.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/learn/:path*',
    '/instructor/:path*',
    '/admin/:path*',
    '/account/:path*',
  ],
};
