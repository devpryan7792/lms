/**
 * PostHog server client — for backend-side event capture.
 */
import { PostHog } from 'posthog-node'
import { env } from './env.js'

let cached: PostHog | undefined

export function posthog(): PostHog | null {
  const { POSTHOG_KEY, POSTHOG_HOST } = env()
  if (!POSTHOG_KEY) return null
  if (!cached) {
    cached = new PostHog(POSTHOG_KEY, { host: POSTHOG_HOST, flushAt: 20, flushInterval: 10000 })
  }
  return cached
}
