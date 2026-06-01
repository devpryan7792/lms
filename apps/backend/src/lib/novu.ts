/**
 * Novu notification SDK (used inside the `notifications` BullMQ worker).
 *
 * Per AGENTS.md "What NOT To Do": never call Novu's API directly from a route
 * handler — push a notifications BullMQ job instead.
 */
import { Novu } from '@novu/node'
import { env } from './env.js'

let cached: Novu | undefined

export function novu(): Novu {
  if (!cached) {
    const { NOVU_API_KEY, NOVU_API_URL } = env()
    if (!NOVU_API_KEY) {
      throw new Error('NOVU_API_KEY is not configured')
    }
    cached = new Novu(NOVU_API_KEY, { backendUrl: NOVU_API_URL })
  }
  return cached
}
