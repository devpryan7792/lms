/**
 * Attach a request id (nanoid) to every request — used for logs + Sentry.
 */
import { nanoid } from 'nanoid'
import { createMiddleware } from 'hono/factory'

export const requestIdMiddleware = createMiddleware(async (c, next) => {
  const id = c.req.header('x-request-id') ?? nanoid(12)
  c.set('requestId', id)
  c.header('x-request-id', id)
  await next()
})
