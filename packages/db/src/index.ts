/**
 * @lms/db — Prisma client singleton.
 *
 * Per AGENTS.md "Database Rules":
 *   - The Prisma client is instantiated once and exported here.
 *   - Never instantiate `new PrismaClient()` anywhere else.
 *
 * In Node (Hono backend, BullMQ worker) we cache the client on
 * `globalThis` so hot-reload (tsx watch) doesn't blow the connection pool.
 */
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['warn', 'error']
        : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

export * from '@prisma/client'
export { Prisma } from '@prisma/client'
