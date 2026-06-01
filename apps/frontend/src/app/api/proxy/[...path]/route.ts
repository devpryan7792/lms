/**
 * Same-origin proxy → backend.
 *
 * Client components must NOT call the backend directly because:
 *   - The auth token lives in an httpOnly cookie (per AGENTS.md).
 *   - That cookie is bound to the frontend origin.
 * This proxy reads the cookie server-side, attaches it as a Bearer header,
 * and forwards the request to the backend. The response body is streamed
 * back unchanged.
 *
 * Forwarded methods: GET / POST / PATCH / PUT / DELETE.
 * Body handling: the raw request body stream is passed through; this works
 * for JSON and binary uploads alike.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE } from '@/lib/auth';
import { publicEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

async function proxy(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const search = req.nextUrl.searchParams.toString();
  const target =
    `${publicEnv.API_URL}/api/${path.join('/')}` + (search ? `?${search}` : '');

  const token = req.cookies.get(AUTH_COOKIE)?.value;
  const outHeaders = new Headers();
  for (const [k, v] of req.headers.entries()) {
    // Strip hop-by-hop + host headers; let fetch set its own.
    if (
      ['host', 'connection', 'content-length', 'cookie', 'authorization'].includes(
        k.toLowerCase(),
      )
    ) {
      continue;
    }
    outHeaders.set(k, v);
  }
  if (token) outHeaders.set('Authorization', `Bearer ${token}`);

  const init: RequestInit = {
    method: req.method,
    headers: outHeaders,
    cache: 'no-store',
  };
  if (!['GET', 'HEAD'].includes(req.method)) {
    init.body = await req.arrayBuffer();
  }

  const backendRes = await fetch(target, init);
  const passthroughHeaders = new Headers();
  for (const [k, v] of backendRes.headers.entries()) {
    if (['transfer-encoding', 'connection'].includes(k.toLowerCase())) continue;
    passthroughHeaders.set(k, v);
  }
  return new NextResponse(backendRes.body, {
    status: backendRes.status,
    headers: passthroughHeaders,
  });
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as PUT,
  proxy as DELETE,
};
