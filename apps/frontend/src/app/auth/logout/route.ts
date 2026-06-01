/**
 * /auth/logout — clears the `lms-token` cookie and bounces the user
 * through Authentik's end-session endpoint, which terminates the SSO
 * session and finally redirects back to "/".
 */
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, buildEndSessionUrl } from '@/lib/auth';
import { serverEnv } from '@/lib/env';

export function GET(_req: NextRequest) {
  const env = serverEnv();
  const endSession = buildEndSessionUrl(env.FRONTEND_URL + '/');
  const res = NextResponse.redirect(endSession);
  res.cookies.delete({ name: AUTH_COOKIE, path: '/' });
  return res;
}

export const POST = GET;
