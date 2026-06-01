/**
 * Backend API client.
 *
 * Two paths:
 *  - apiServer(...): for server components / route handlers. Reads the
 *    `lms-token` cookie via next/headers and forwards it as a Bearer token.
 *  - apiClient(...): for client components. The cookie is httpOnly so the
 *    browser sends it automatically; we route through the same-origin
 *    `/api/proxy` (added in a later PR) when cross-origin auth is needed.
 *    For now this just calls the backend directly using credentials.
 *
 * AGENTS.md "Auth Rules": never store the token in JS-accessible storage.
 * Never put credentials in client code — only the httpOnly cookie.
 */
import { publicEnv } from './env';
import { AUTH_COOKIE } from './auth';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ApiErrorBody {
  error?: string;
  code?: string;
  status?: number;
}

async function unwrap<T>(res: Response): Promise<T> {
  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }
  let body: ApiErrorBody = {};
  try {
    body = (await res.json()) as ApiErrorBody;
  } catch {
    // non-JSON error body — leave defaults
  }
  throw new ApiError(res.status, body.code, body.error ?? res.statusText);
}

/**
 * Server-side fetch — must be called from a server component, route
 * handler, or middleware. Forwards the auth cookie as Bearer.
 *
 * Dynamic import of next/headers keeps this file usable in tests that
 * don't have the Next runtime.
 */
export async function apiServer<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const { cookies } = await import('next/headers');
  const jar = await cookies();
  const token = jar.get(AUTH_COOKIE)?.value;

  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`${publicEnv.API_URL}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });
  return unwrap<T>(res);
}

/**
 * Client-side fetch — works inside `'use client'` components. Token is
 * NOT sent here because it lives in an httpOnly cookie; this fetch goes
 * through `/api/proxy/*` (introduced alongside the search UI in PR 7)
 * which attaches the Bearer header on the server side. Until then,
 * client-component calls should be limited to public endpoints.
 */
export async function apiClient<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`/api/proxy${path}`, {
    ...init,
    credentials: 'include',
  });
  return unwrap<T>(res);
}
