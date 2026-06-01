/**
 * Authentik OIDC helpers (server-only).
 *
 * Flow:
 *   1. /auth/login         → builds /application/o/authorize/ URL + redirect
 *   2. Authentik           → user logs in / approves
 *   3. /auth/callback      → exchanges `code` at /application/o/token/
 *                            sets httpOnly `lms-token` cookie with the
 *                            access token, redirects to next URL
 *   4. /auth/logout        → clears cookie + redirects to end_session
 *
 * AGENTS.md "Auth Rules":
 *   - Token stored in httpOnly cookie `lms-token`.
 *   - Next.js middleware checks the cookie — does NOT call backend per req.
 *   - All API calls send `Authorization: Bearer {token}`.
 */
import 'server-only';
import { serverEnv } from './env';

/** Cookie name set by /auth/callback. Read by middleware + API helpers. */
export const AUTH_COOKIE = 'lms-token';

/**
 * Build the OIDC authorize URL.
 *
 * Authentik exposes `/application/o/authorize/` under AUTHENTIK_URL.
 * We request `openid profile email` plus the `groups` scope which Authentik
 * includes in the access token (see AGENTS.md — roles come from JWT `groups`).
 */
export function buildAuthorizeUrl(opts: {
  state: string;
  redirectUri: string;
}): string {
  const env = serverEnv();
  const url = new URL(`${stripTrailingSlash(env.AUTHENTIK_URL)}/application/o/authorize/`);
  url.searchParams.set('client_id', env.AUTHENTIK_CLIENT_ID);
  url.searchParams.set('redirect_uri', opts.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid profile email');
  url.searchParams.set('state', opts.state);
  return url.toString();
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
}

/**
 * Exchange an authorization code for tokens at /application/o/token/.
 * Used by /auth/callback. Throws on non-200.
 */
export async function exchangeCodeForToken(opts: {
  code: string;
  redirectUri: string;
}): Promise<TokenResponse> {
  const env = serverEnv();
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: opts.code,
    redirect_uri: opts.redirectUri,
    client_id: env.AUTHENTIK_CLIENT_ID,
    client_secret: env.AUTHENTIK_CLIENT_SECRET,
  });

  const res = await fetch(
    `${stripTrailingSlash(env.AUTHENTIK_URL)}/application/o/token/`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      // OIDC token endpoint must never be cached.
      cache: 'no-store',
    },
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Token exchange failed (${res.status}): ${text}`);
  }
  return (await res.json()) as TokenResponse;
}

/**
 * Build the Authentik end-session URL for /auth/logout to redirect to.
 */
export function buildEndSessionUrl(postLogoutRedirect: string): string {
  const env = serverEnv();
  const url = new URL(
    `${stripTrailingSlash(env.AUTHENTIK_URL)}/application/o/${env.AUTHENTIK_APP_SLUG}/end-session/`,
  );
  url.searchParams.set('post_logout_redirect_uri', postLogoutRedirect);
  return url.toString();
}

function stripTrailingSlash(u: string): string {
  return u.endsWith('/') ? u.slice(0, -1) : u;
}
