/**
 * Health check.
 * Liveness probe — does NOT touch Postgres/Redis (those are checked in `/ready`).
 */
import { Hono } from 'hono'

const health = new Hono()

health.get('/', (c) => c.json({ status: 'ok', service: '@lms/backend', version: '0.1.0' }))

export default health
