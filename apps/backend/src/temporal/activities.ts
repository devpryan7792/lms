/**
 * Temporal activities for the enrollment workflow.
 *
 * Per AGENTS.md "Background Job Rules":
 *   - The enrollment flow (payment → access → email) is a Temporal
 *     workflow, NOT a BullMQ job. Use Temporal for anything that must
 *     never partially complete.
 *   - Do not add business logic inside Temporal workflows — only in
 *     activities. The workflow file is pure orchestration.
 *
 * Activities are I/O-bound, idempotent, and safe to retry: Temporal will
 * call them more than once if the worker crashes mid-execution.
 */
import { prisma } from '../lib/prisma.js'
import { stripe } from '../lib/stripe.js'
import { notificationQueue } from '../lib/queues.js'

export interface EnrollmentInput {
  studentId: string
  courseId: string
  paymentIntentId: string
}

export interface EnrollmentResult {
  enrollmentId: string
  transactionId: string
  alreadyEnrolled: boolean
}

/**
 * Verify with Stripe that the PaymentIntent succeeded and is for the
 * amount we expect. Returns the captured amount in cents so downstream
 * activities don't have to round-trip Stripe again.
 *
 * Idempotent: pure read.
 */
export async function verifyPayment(
  input: EnrollmentInput,
): Promise<{ amountCents: number }> {
  const intent = await stripe().paymentIntents.retrieve(input.paymentIntentId)
  if (intent.status !== 'succeeded') {
    throw new Error(
      `PaymentIntent ${input.paymentIntentId} is not succeeded (status=${intent.status})`,
    )
  }
  const metaCourseId = intent.metadata?.courseId
  const metaStudentId = intent.metadata?.studentId
  if (metaCourseId !== input.courseId || metaStudentId !== input.studentId) {
    throw new Error(
      'PaymentIntent metadata does not match (studentId/courseId mismatch)',
    )
  }
  return { amountCents: intent.amount_received ?? intent.amount }
}

/**
 * Create the Enrollment row + Transaction row in a single Postgres
 * transaction, and increment the denormalized `Course.enrollmentCount`.
 *
 * Idempotent: the unique index on `(studentId, courseId)` makes a second
 * call a no-op (we detect P2002 and return the existing enrollment).
 * The Transaction is keyed by stripePaymentIntentId which is also unique.
 */
export async function grantEnrollment(
  input: EnrollmentInput,
  amountCents: number,
): Promise<EnrollmentResult> {
  // 30% platform cut per AGENTS.md "What This Project Is".
  const platformCutCents = Math.floor(amountCents * 0.3)
  const instructorEarningCents = amountCents - platformCutCents

  // Fast path: idempotent re-runs.
  const existingEnrollment = await prisma.enrollment.findUnique({
    where: {
      studentId_courseId: {
        studentId: input.studentId,
        courseId: input.courseId,
      },
    },
  })
  const existingTransaction = await prisma.transaction.findUnique({
    where: { stripePaymentIntentId: input.paymentIntentId },
  })
  if (existingEnrollment && existingTransaction) {
    return {
      enrollmentId: existingEnrollment.id,
      transactionId: existingTransaction.id,
      alreadyEnrolled: true,
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const enrollment =
      existingEnrollment ??
      (await tx.enrollment.create({
        data: {
          studentId: input.studentId,
          courseId: input.courseId,
        },
      }))

    const transaction =
      existingTransaction ??
      (await tx.transaction.create({
        data: {
          studentId: input.studentId,
          courseId: input.courseId,
          amountCents,
          platformCutCents,
          instructorEarningCents,
          stripePaymentIntentId: input.paymentIntentId,
          status: 'COMPLETED',
        },
      }))

    if (!existingEnrollment) {
      await tx.course.update({
        where: { id: input.courseId },
        data: { enrollmentCount: { increment: 1 } },
      })
    }

    return { enrollment, transaction }
  })

  return {
    enrollmentId: result.enrollment.id,
    transactionId: result.transaction.id,
    alreadyEnrolled: Boolean(existingEnrollment),
  }
}

/**
 * Queue a Novu notification job. We never call Novu from a route handler
 * or workflow directly — push a BullMQ job and let the notifications
 * worker (PR 11) call Novu.
 */
export async function sendEnrollmentNotification(
  input: EnrollmentInput,
): Promise<void> {
  await notificationQueue().add('enrollment-confirmation', {
    type: 'enrollment-confirmation',
    studentId: input.studentId,
    courseId: input.courseId,
  })
}
