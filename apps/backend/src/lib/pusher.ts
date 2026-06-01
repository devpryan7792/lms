/**
 * Soketi (Pusher-compatible) server SDK.
 *
 * Used to authorize private/presence channel subscriptions and to broadcast
 * server-side events (notifications, recording-ready, etc).
 */
import Pusher from 'pusher'
import { env } from './env.js'

let cached: Pusher | undefined

export function pusher(): Pusher {
  if (!cached) {
    const { SOKETI_APP_ID, SOKETI_APP_KEY, SOKETI_APP_SECRET, SOKETI_HOST, SOKETI_PORT } =
      env()
    cached = new Pusher({
      appId: SOKETI_APP_ID,
      key: SOKETI_APP_KEY,
      secret: SOKETI_APP_SECRET,
      host: SOKETI_HOST,
      port: String(SOKETI_PORT),
      useTLS: false,
    })
  }
  return cached
}
