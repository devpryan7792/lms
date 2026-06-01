/**
 * Temporal workflows.
 *
 * Per AGENTS.md "Background Job Rules":
 *   - Do not add business logic inside Temporal workflows — only in
 *     activities. This file is pure orchestration: it sequences
 *     activities and defines retry policies.
 *
 * Workflows here MUST be deterministic. Do not import Prisma/Stripe/etc.
 * directly — they go through `proxyActivities` so Temporal can replay
 * them.
 */
import { proxyActivities } from '@temporalio/workflow'
import type * as activities from './activities.js'

const {
  verifyPayment,
  grantEnrollment,
  sendEnrollmentNotification,
} = proxyActivities<typeof activities>({
  startToCloseTimeout: '1 minute',
  retry: {
    maximumAttempts: 5,
    initialInterval: '2s',
    backoffCoefficient: 2,
    maximumInterval: '30s',
  },
})

export interface EnrollmentWorkflowInput {
  studentId: string
  courseId: string
  paymentIntentId: string
}

export interface EnrollmentWorkflowResult {
  enrollmentId: string
  transactionId: string
  alreadyEnrolled: boolean
}

/**
 * Paid-enrollment workflow.
 *
 *   1. verifyPayment    — confirm the Stripe PaymentIntent succeeded
 *   2. grantEnrollment  — create Enrollment + Transaction rows atomically
 *   3. sendEnrollmentNotification — enqueue Novu notification job
 *
 * If any step fails its retry budget, the workflow itself fails and is
 * visible in the Temporal UI for manual intervention. There is no
 * compensating "refund" path in the portfolio build — manual via Stripe
 * dashboard.
 */
export async function enrollmentWorkflow(
  input: EnrollmentWorkflowInput,
): Promise<EnrollmentWorkflowResult> {
  const { amountCents } = await verifyPayment(input)
  const result = await grantEnrollment(input, amountCents)
  await sendEnrollmentNotification(input)
  return result
}
