/**
 * Prometheus metrics endpoint — scraped by the observability stack.
 *
 * Uses `prom-client` default registry; custom metrics should be registered
 * against `register` in `src/lib/metrics.ts` (added in PR 15).
 */
import { Hono } from 'hono'
import { collectDefaultMetrics, register } from 'prom-client'

let initialized = false

function ensureInitialized(): void {
  if (initialized) return
  collectDefaultMetrics({ prefix: 'lms_backend_' })
  initialized = true
}

const metrics = new Hono()

metrics.get('/', async (c) => {
  ensureInitialized()
  const body = await register.metrics()
  return c.text(body, 200, { 'Content-Type': register.contentType })
})

export default metrics
