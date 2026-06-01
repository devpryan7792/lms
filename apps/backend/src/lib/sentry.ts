/**
 * GlitchTip / Sentry initialization.
 *
 * Per AGENTS.md "What NOT To Do": never `console.log` for errors —
 * use `Sentry.captureException(err)`.
 */
import * as Sentry from '@sentry/node'
import { env } from './env.js'

let initialized = false

export function initSentry(): void {
  if (initialized) return
  const { SENTRY_DSN, NODE_ENV } = env()
  if (!SENTRY_DSN) {
    return
  }
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: NODE_ENV,
    tracesSampleRate: NODE_ENV === 'production' ? 0.1 : 1.0,
  })
  initialized = true
}

export { Sentry }
