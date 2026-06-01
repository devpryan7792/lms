/**
 * Global error handler.
 *
 * Returns the `ApiError` shape from `@lms/types`:
 *   { error: string, code?: string, status: number }
 *
 * Per AGENTS.md "What NOT To Do": never `console.log` — use Sentry.
 */
import type { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ApiError } from '@lms/types'
import { Sentry } from '../lib/sentry.js'

export function registerErrorHandler(app: Hono): void {
  app.onError((err, c) => buildErrorResponse(err, c))

  app.notFound((c) =>
    c.json<ApiError>(
      {
        error: `Route not found: ${c.req.method} ${c.req.path}`,
        code: 'NOT_FOUND',
        status: 404,
      },
      404,
    ),
  )
}

function buildErrorResponse(err: Error, c: Context): Response {
  if (err instanceof HTTPException) {
    return c.json<ApiError>(
      {
        error: err.message,
        code: err.message.toUpperCase().replace(/\s+/g, '_'),
        status: err.status,
      },
      err.status,
    )
  }

  // Unknown error — capture and return 500.
  Sentry.captureException(err)
  console.error('[unhandled error]', err)
  return c.json<ApiError>(
    {
      error: 'Internal server error',
      code: 'INTERNAL',
      status: 500,
    },
    500,
  )
}
