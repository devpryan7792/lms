/**
 * Stripe SDK.
 *
 * Used by the payments route (PaymentIntent creation) and the webhooks route
 * (signature verification). Webhook secret is separate; see env.
 */
import Stripe from 'stripe'
import { env } from './env.js'

let cached: Stripe | undefined

export function stripe(): Stripe {
  if (!cached) {
    const { STRIPE_SECRET_KEY } = env()
    if (!STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY is not configured')
    }
    cached = new Stripe(STRIPE_SECRET_KEY, {
      // Pin API version explicitly per Stripe best practice. Matches the
      // version baked into the @types in the installed SDK.
      apiVersion: '2025-02-24.acacia',
      typescript: true,
    })
  }
  return cached
}
