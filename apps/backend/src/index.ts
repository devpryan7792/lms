/**
 * Backend HTTP server entry point.
 *
 * Layout per TRD §7:
 *   - Public, no-auth routes mounted before `authMiddleware`.
 *   - Everything under `/api/*` requires a valid Authentik JWT.
 *   - BullMQ workers + Temporal worker live in `./worker.ts` (separate process).
 */
import './types/hono.js' // side-effect: extend Hono ContextVariableMap

import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'

import { env } from './lib/env.js'
import { initSentry } from './lib/sentry.js'

import { authMiddleware } from './middleware/auth.js'
import { registerErrorHandler } from './middleware/error.js'
import { requestIdMiddleware } from './middleware/request-id.js'

// Route imports
import admin from './routes/admin.js'
import authRoutes from './routes/auth.js'
import courses from './routes/courses.js'
import enrollments from './routes/enrollments.js'
import health from './routes/health.js'
import instructor from './routes/instructor.js'
import lessons from './routes/lessons.js'
import liveClasses from './routes/live-classes.js'
import metrics from './routes/metrics.js'
import notifications from './routes/notifications.js'
import payments from './routes/payments.js'
import quizzes from './routes/quizzes.js'
import reviews from './routes/reviews.js'
import search from './routes/search.js'
import soketi from './routes/soketi.js'
import uploads from './routes/uploads.js'
import webhooks from './routes/webhooks.js'

initSentry()

export function createApp(): Hono {
  const app = new Hono()

  // ── Global middleware ─────────────────────────────────────
  app.use('*', requestIdMiddleware)
  app.use('*', logger())
  app.use('*', secureHeaders())
  app.use(
    '*',
    cors({
      origin: env().FRONTEND_URL,
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
    }),
  )

  // ── Liveness + Prometheus (no auth) ───────────────────────
  app.route('/health', health)
  app.route('/metrics', metrics)

  // ── Public API routes (no auth at the mount point) ────────
  // NB: webhooks validates the Stripe signature in-handler; courses
  // and search are public-browseable; reviews list is public.
  app.route('/api/webhooks', webhooks)
  app.route('/api/search', search)
  app.route('/api/courses', courses) // route file applies auth per-handler
  app.route('/api/reviews', reviews) // ditto

  // ── Mounts that gate ALL handlers behind authMiddleware ───
  app.use('/api/auth/*', authMiddleware)
  app.use('/api/soketi/*', authMiddleware)
  app.use('/api/lessons/*', authMiddleware)
  app.use('/api/uploads/*', authMiddleware)
  app.use('/api/enrollments/*', authMiddleware)
  app.use('/api/payments/*', authMiddleware)
  app.use('/api/quizzes/*', authMiddleware)
  app.use('/api/live-classes/*', authMiddleware)
  app.use('/api/notifications/*', authMiddleware)
  app.use('/api/instructor/*', authMiddleware)
  app.use('/api/admin/*', authMiddleware)

  app.route('/api/auth', authRoutes)
  app.route('/api/soketi', soketi)
  app.route('/api/lessons', lessons)
  app.route('/api/uploads', uploads)
  app.route('/api/enrollments', enrollments)
  app.route('/api/payments', payments)
  app.route('/api/quizzes', quizzes)
  app.route('/api/live-classes', liveClasses)
  app.route('/api/notifications', notifications)
  app.route('/api/instructor', instructor)
  app.route('/api/admin', admin)

  registerErrorHandler(app)

  return app
}

const app = createApp()

const port = env().PORT
serve({ fetch: app.fetch, port }, ({ port: bound }) => {
  console.info(`[@lms/backend] listening on http://localhost:${bound}`)
})

export default app
