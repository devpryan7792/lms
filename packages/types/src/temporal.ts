/**
 * Temporal workflow and activity I/O contracts.
 * Source of truth: LMS_Backend_Schema.md §7.
 */

export const TEMPORAL_TASK_QUEUE = 'lms-main'

/** Workflow ID convention: `enrollment-{stripePaymentIntentId}`. */
export const enrollmentWorkflowId = (stripePaymentIntentId: string): string =>
  `enrollment-${stripePaymentIntentId}`

// ─── Enrollment workflow ─────────────────────────────────────

export type EnrollmentWorkflowInput = {
  studentId: string
  courseId: string
  amountCents: number
  stripePaymentIntentId: string
  /** e.g. 30 */
  platformCutPercent: number
}

// ─── Activity I/O ────────────────────────────────────────────

export type CreateTransactionInput = {
  studentId: string
  courseId: string
  amountCents: number
  platformCutPercent: number
  stripePaymentIntentId: string
}
/** transactionId */
export type CreateTransactionOutput = string

export type CreateEnrollmentInput = {
  studentId: string
  courseId: string
}
/** enrollmentId */
export type CreateEnrollmentOutput = string

export type IncrementEnrollmentCountInput = {
  courseId: string
}

export type SyncCourseToTypesenseInput = {
  courseId: string
}

export type SendEnrollmentNotificationInput = {
  studentId: string
  courseId: string
}
