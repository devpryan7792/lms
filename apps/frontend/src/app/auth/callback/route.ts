/**
 * /auth/callback — OIDC redirect target.
 *
 * Validates the state cookie, exchanges the authorization code for an
 * access token, and sets the httpOnly `lms-token` cookie. Then redirects
 * to the `next` URL the user originally requested (default /dashboard).
 *
 * AGENTS.md "Auth Rules": token stored only in the httpOnly cookie.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, exchangeCodeForToken } from '@/lib/auth';
import { serverEnv } from '@/lib/env';

const STATE_COOKIE = 'lms-oauth-state';
const NEXT_COOKIE = 'lms-oauth-next';

export async function GET(req: NextRequest) {
  const env = serverEnv();
  const url = req.nextUrl;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error) {
    return new NextResponse(
      `OIDC error: ${error}: ${url.searchParams.get('error_description') ?? ''}`,
      { status: 400 },
    );
  }

  if (!code || !state) {
    return new NextResponse('Missing code/state', { status: 400 });
  }

  const expectedState = req.cookies.get(STATE_COOKIE)?.value;
  if (!expectedState || expectedState !== state) {
    return new NextResponse('Invalid OAuth state', { status: 400 });
  }

  const redirectUri = `${env.FRONTEND_URL}/auth/callback`;
  let tokens;
  try {
    tokens = await exchangeCodeForToken({ code, redirectUri });
  } catch (err) {
    return new NextResponse(
      `Token exchange failed: ${(err as Error).message}`,
      { status: 502 },
    );
  }

  const next = req.cookies.get(NEXT_COOKIE)?.value ?? '/dashboard';
  const res = NextResponse.redirect(new URL(next, env.FRONTEND_URL));

  const secure = env.NODE_ENV === 'production';
  res.cookies.set(AUTH_COOKIE, tokens.access_token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: tokens.expires_in,
  });
  // Clear single-use OAuth state cookies.
  res.cookies.delete({ name: STATE_COOKIE, path: '/auth' });
  res.cookies.delete({ name: NEXT_COOKIE, path: '/auth' });
  return res;
}
