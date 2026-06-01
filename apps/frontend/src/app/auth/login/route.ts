/**
 * /auth/login — entry point of the OIDC flow.
 *
 * Steps:
 *   1. Generate a state nonce, store it in a short-lived httpOnly cookie.
 *   2. Build the Authentik /authorize URL with our callback as redirect_uri.
 *   3. Redirect the user to Authentik.
 *
 * After login, Authentik redirects back to /auth/callback?code=...&state=...
 * which exchanges the code for a token and sets the `lms-token` cookie.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { buildAuthorizeUrl } from '@/lib/auth';
import { serverEnv } from '@/lib/env';

const STATE_COOKIE = 'lms-oauth-state';
const NEXT_COOKIE = 'lms-oauth-next';

export function GET(req: NextRequest) {
  const env = serverEnv();
  const next = req.nextUrl.searchParams.get('next') ?? '/dashboard';

  // Cryptographically-random state. Edge runtime has Web Crypto.
  const state = crypto.randomUUID();
  const redirectUri = `${env.FRONTEND_URL}/auth/callback`;
  const authorizeUrl = buildAuthorizeUrl({ state, redirectUri });

  const res = NextResponse.redirect(authorizeUrl);
  const secure = env.NODE_ENV === 'production';
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/auth',
    maxAge: 10 * 60, // 10 minutes
  });
  res.cookies.set(NEXT_COOKIE, next, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/auth',
    maxAge: 10 * 60,
  });
  return res;
}
