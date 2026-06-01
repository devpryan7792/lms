/**
 * Authentik JWT auth middleware.
 *
 * Per AGENTS.md "Auth Rules":
 *   - Validate JWT via Authentik JWKS endpoint.
 *   - `user.groups` comes from the JWT `groups` claim.
 *   - The token is on `Authorization: Bearer ...`.
 *
 * JWKS URL: `{AUTHENTIK_URL}/application/o/{slug}/jwks/`.
 */
import type { JWTPayload, JWTVerifyResult } from 'jose'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { HTTPException } from 'hono/http-exception'
import { createMiddleware } from 'hono/factory'
import { authentikIssuer, authentikJwksUrl } from '../lib/env.js'
import type { AuthUser } from '../types/hono.js'

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | undefined

function jwks(): ReturnType<typeof createRemoteJWKSet> {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(new URL(authentikJwksUrl()))
  }
  return cachedJwks
}

export type AuthClaims = JWTPayload & {
  email?: string
  groups?: string[]
}

/**
 * Verify an Authentik-issued JWT and return its claims.
 * Exposed for unit testing.
 */
export async function verifyAuthentikToken(token: string): Promise<JWTVerifyResult<AuthClaims>> {
  return jwtVerify<AuthClaims>(token, jwks(), {
    issuer: authentikIssuer(),
  })
}

export const authMiddleware = createMiddleware(async (c, next) => {
  const header = c.req.header('Authorization')
  if (!header?.startsWith('Bearer ')) {
    throw new HTTPException(401, { message: 'Missing or malformed Authorization header' })
  }

  const token = header.slice('Bearer '.length).trim()

  let payload: AuthClaims
  try {
    const result = await verifyAuthentikToken(token)
    payload = result.payload
  } catch {
    throw new HTTPException(401, { message: 'Invalid or expired token' })
  }

  if (!payload.sub) {
    throw new HTTPException(401, { message: 'Token missing subject' })
  }

  const user: AuthUser = {
    id: payload.sub,
    email: payload.email ?? '',
    groups: payload.groups ?? [],
  }
  c.set('user', user)
  await next()
})

/**
 * Optional auth — sets `c.user` if a valid Bearer token is present,
 * but does not reject the request when none is. Used on routes whose
 * behavior changes for logged-in users (e.g. DRAFT course detail
 * visibility for the owner) but that anonymous callers can still hit.
 */
export const optionalAuthMiddleware = createMiddleware(async (c, next) => {
  const header = c.req.header('Authorization')
  if (header?.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim()
    try {
      const { payload } = await verifyAuthentikToken(token)
      if (payload.sub) {
        const user: AuthUser = {
          id: payload.sub,
          email: payload.email ?? '',
          groups: payload.groups ?? [],
        }
        c.set('user', user)
      }
    } catch {
      // Ignore — caller will be treated as anonymous.
    }
  }
  await next()
})

/**
 * Role-based access — checks the JWT `groups` claim.
 * Must be mounted after `authMiddleware`.
 */
export type Role = 'instructors' | 'admins'

export const requireRole = (role: Role) =>
  createMiddleware(async (c, next) => {
    const user = c.get('user')
    if (!user) {
      throw new HTTPException(401, { message: 'Not authenticated' })
    }
    if (!user.groups.includes(role)) {
      throw new HTTPException(403, { message: `Requires '${role}' role` })
    }
    await next()
  })
