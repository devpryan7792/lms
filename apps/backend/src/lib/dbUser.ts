/**
 * Helper to bridge the JWT identity (sub claim = authentikId) to the
 * local `users` row. Every authenticated route that needs to write
 * (instructorId, studentId, etc.) needs the *local* user.id — Authentik
 * IDs are not foreign keys anywhere.
 *
 * `groups` from the JWT is the source of truth for role checks (see
 * middleware/auth.ts `requireRole`). The local `users.isInstructor`
 * column is a cache that we set/unset on each upsert based on JWT groups.
 */
import type { Context } from 'hono'
import { prisma, type User } from '@lms/db'

const INSTRUCTOR_GROUP = 'instructors'

/**
 * Find-or-create the local User for the currently authenticated JWT.
 * Idempotent.
 */
export async function getOrCreateDbUser(c: Context): Promise<User> {
  const auth = c.get('user')
  const isInstructor = auth.groups.includes(INSTRUCTOR_GROUP)

  return prisma.user.upsert({
    where: { authentikId: auth.id },
    update: { email: auth.email, isInstructor },
    create: {
      authentikId: auth.id,
      email: auth.email,
      name: auth.email.split('@')[0] ?? 'User',
      isInstructor,
    },
  })
}
