/**
 * /api/webhooks/stripe — Stripe webhook receiver.
 *
 * Per AGENTS.md:
 *   - This route is public (no auth middleware) — it validates the
 *     Stripe signature in-handler.
 *   - On `payment_intent.succeeded`, start the enrollment Temporal
 *     workflow. Idempotency is handled inside the workflow (the
 *     unique stripePaymentIntentId on Transaction makes re-runs safe).
 *
 * Workflow id: `enroll-{paymentIntentId}` so Temporal de-duplicates
 * webhook retries automatically.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type Stripe from 'stripe'
import { stripe } from '../lib/stripe.js'
import { env } from '../lib/env.js'
import { temporalClient } from '../lib/temporal.js'
import { ENROLLMENT_TASK_QUEUE } from '../temporal/worker.js'
import {
  enrollmentWorkflow,
  type EnrollmentWorkflowInput,
} from '../temporal/workflows.js'
import { Sentry } from '../lib/sentry.js'

const webhooks = new Hono()

webhooks.post('/stripe', async (c) => {
  const sig = c.req.header('stripe-signature')
  if (!sig) throw new HTTPException(400, { message: 'Missing stripe-signature' })

  const secret = env().STRIPE_WEBHOOK_SECRET
  if (!secret) {
    Sentry.captureMessage('STRIPE_WEBHOOK_SECRET not configured')
    throw new HTTPException(500, {
      message: 'Webhook secret not configured on server',
    })
  }

  // Stripe needs the raw bytes for signature verification. Hono exposes
  // them via c.req.raw.text().
  const raw = await c.req.raw.text()

  let event: Stripe.Event
  try {
    event = stripe().webhooks.constructEvent(raw, sig, secret)
  } catch (err) {
    Sentry.captureException(err, { extra: { stage: 'webhook.verify' } })
    throw new HTTPException(400, {
      message: `Webhook signature verification failed: ${(err as Error).message}`,
    })
  }

  switch (event.type) {
    case 'payment_intent.succeeded': {
      const intent = event.data.object
      const studentId = intent.metadata?.studentId
      const courseId = intent.metadata?.courseId
      if (!studentId || !courseId) {
        Sentry.captureMessage(
          `PaymentIntent ${intent.id} missing studentId/courseId metadata`,
        )
        // 200 so Stripe doesn't keep retrying a permanently-bad event.
        return c.json({ received: true, skipped: true })
      }

      const input: EnrollmentWorkflowInput = {
        studentId,
        courseId,
        paymentIntentId: intent.id,
      }

      try {
        const client = await temporalClient()
        await client.workflow.start(enrollmentWorkflow, {
          taskQueue: ENROLLMENT_TASK_QUEUE,
          workflowId: `enroll-${intent.id}`,
          args: [input],
          workflowIdReusePolicy: 'ALLOW_DUPLICATE',
        })
      } catch (err) {
        // WorkflowExecutionAlreadyStarted is fine — Temporal deduped.
        const name = (err as { name?: string }).name ?? ''
        if (!name.includes('AlreadyStarted')) {
          Sentry.captureException(err, {
            extra: { stage: 'webhook.workflow_start', intentId: intent.id },
          })
          throw new HTTPException(500, {
            message: 'Failed to start enrollment workflow',
          })
        }
      }
      return c.json({ received: true })
    }

    default:
      // Stripe sends many event types; ignore the ones we don't care
      // about but ack so it doesn't keep retrying.
      return c.json({ received: true, ignored: event.type })
  }
})

export default webhooks
