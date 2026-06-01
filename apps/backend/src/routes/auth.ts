/**
 * Auth-related endpoints.
 *
 *   GET /api/auth/me   → current user profile (from JWT + Postgres).
 *
 * The full set of OIDC redirect routes lives on the frontend (Next.js
 * `/auth/login`, `/auth/callback`, `/auth/logout`); the backend only verifies
 * tokens and serves the authoritative profile.
 */
import { Hono } from 'hono'
import { prisma } from '../lib/prisma.js'

const auth = new Hono()

auth.get('/me', async (c) => {
  const user = c.get('user')

  // Upsert by authentikId — fills the local row on first call after Authentik signup.
  const dbUser = await prisma.user.upsert({
    where: { authentikId: user.id },
    update: { email: user.email },
    create: {
      authentikId: user.id,
      email: user.email,
      name: user.email.split('@')[0] ?? 'User',
    },
  })

  return c.json({
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    avatarUrl: dbUser.avatarUrl,
    bio: dbUser.bio,
    isInstructor: dbUser.isInstructor,
    groups: user.groups,
  })
})

export default auth
