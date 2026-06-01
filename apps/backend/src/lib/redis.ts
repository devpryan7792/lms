/**
 * Redis (Valkey) client — used for BullMQ queues, sessions, presigned URL
 * keys, playback position cache.
 *
 * Single connection shared between request handlers; BullMQ queues use their
 * own connection internally (see ./queues.ts).
 */
import { Redis } from 'ioredis'
import { env } from './env.js'

let cached: Redis | undefined

export function redis(): Redis {
  if (!cached) {
    cached = new Redis(env().REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    })
  }
  return cached
}

/**
 * BullMQ requires `maxRetriesPerRequest: null` on its connection.
 * Reuse the same config via this helper.
 */
export function redisConnectionOptions(): {
  host: string
  port: number
  password?: string
  username?: string
} {
  const url = new URL(env().REDIS_URL)
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    ...(url.password ? { password: url.password } : {}),
    ...(url.username ? { username: url.username } : {}),
  }
}
