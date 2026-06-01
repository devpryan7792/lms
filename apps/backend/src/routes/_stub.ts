/**
 * Helper that builds a 501 stub router for routes implemented in later PRs.
 *
 * Use the public/auth boolean to vary the 501 message but keep route topology
 * present so cross-imports type-check cleanly today.
 */
import { Hono } from 'hono'
import type { ApiError } from '@lms/types'

export function stubRouter(name: string, plannedInPr: string): Hono {
  const r = new Hono()
  r.all('*', (c) =>
    c.json<ApiError>(
      {
        error: `Route '${name}' is not yet implemented (planned in ${plannedInPr})`,
        code: 'NOT_IMPLEMENTED',
        status: 501,
      },
      501,
    ),
  )
  return r
}
