/**
 * /api/payments — Stripe PaymentIntent creation.
 *
 * Per AGENTS.md:
 *   - The enrollment flow (payment → access → email) is a Temporal
 *     workflow. The PaymentIntent is created here; the workflow is
 *     started on webhook receipt by /api/webhooks/stripe (signature-
 *     verified).
 *   - All input is Zod-validated. Errors use the standard shape.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { stripe } from '../lib/stripe.js'
import { getOrCreateDbUser } from '../lib/dbUser.js'
import { authMiddleware } from '../middleware/auth.js'

const payments = new Hono()

const CreateIntentSchema = z.object({
  courseId: z.string().cuid(),
})

/**
 * POST /api/payments/intent  { courseId }  →  { clientSecret, amountCents }
 *
 * Idempotent at the Stripe layer via `idempotency_key = student.id + course.id`
 * so a double-click doesn't create two intents.
 */
payments.post(
  '/intent',
  authMiddleware,
  zValidator('json', CreateIntentSchema),
  async (c) => {
    const me = await getOrCreateDbUser(c)
    const { courseId } = c.req.valid('json')

    const course = await prisma.course.findUnique({ where: { id: courseId } })
    if (!course) throw new HTTPException(404, { message: 'Course not found' })
    if (course.status !== 'PUBLISHED')
      throw new HTTPException(400, { message: 'Course is not published' })
    if (course.isFree)
      throw new HTTPException(400, {
        message: 'Course is free — POST /api/enrollments instead',
      })

    // Idempotency: short-circuit if the student is already enrolled.
    const existing = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: me.id, courseId } },
    })
    if (existing) {
      return c.json({
        alreadyEnrolled: true,
        clientSecret: null,
        amountCents: 0,
      })
    }

    const intent = await stripe().paymentIntents.create(
      {
        amount: course.priceCents,
        currency: 'usd',
        automatic_payment_methods: { enabled: true },
        metadata: {
          studentId: me.id,
          courseId: course.id,
        },
        description: `Enrollment — ${course.title}`,
      },
      { idempotencyKey: `${me.id}:${course.id}` },
    )

    return c.json({
      alreadyEnrolled: false,
      clientSecret: intent.client_secret,
      amountCents: course.priceCents,
      paymentIntentId: intent.id,
    })
  },
)

export default payments
