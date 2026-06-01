/**
 * BullMQ queue names and job payload contracts.
 * Source of truth: LMS_Backend_Schema.md §5.
 */

export const QUEUES = {
  VIDEO_PROCESSING: 'video-processing',
  SEARCH_INDEX: 'search-index',
  NOTIFICATIONS: 'notifications',
  POST_CLASS: 'post-class',
  REVIEW_RATING: 'review-rating',
  /** Periodic Typesense sync. */
  RECONCILE: 'reconcile',
} as const

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES]

// ─── Job payloads ────────────────────────────────────────────

export type VideoProcessingJob = {
  lessonId: string
  /**
   * Optional hint for the raw object path. The processor lists
   * `videos-raw/{lessonId}.*` and uses the first match, so a missing
   * path here is fine — kept for traceability/debugging only.
   */
  rawMinioPath?: string
}

export type SearchIndexJob = {
  courseId: string
  action: 'upsert' | 'delete'
}

export type NotificationJob =
  | { type: 'enrollment-confirmation'; studentId: string; courseId: string }
  | { type: 'live-class-reminder'; liveClassId: string }
  | { type: 'recording-available'; liveClassId: string }
  | { type: 'assignment-submitted'; submissionId: string }
  | { type: 'assignment-graded'; submissionId: string }
  | { type: 'payout-processed'; payoutId: string }
  | { type: 'new-review'; reviewId: string }

export type PostClassJob = {
  liveClassId: string
  /** e.g. 'chunks/{liveClassId}/' */
  chunksMinioPrefix: string
}

export type ReviewRatingJob = {
  courseId: string
}

export type ReconcileJob = Record<string, never>

// ─── Worker config (consumed by `apps/backend/src/workers/index.ts`) ──

export type QueueConfig = {
  attempts: number
  backoff:
    | { type: 'exponential'; delay: number }
    | { type: 'fixed'; delay: number }
    | undefined
  concurrency: number
}

export const QUEUE_CONFIG: Record<QueueName, QueueConfig> = {
  'video-processing': {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    concurrency: 2,
  },
  'search-index': {
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    concurrency: 10,
  },
  notifications: {
    attempts: 3,
    backoff: { type: 'fixed', delay: 3000 },
    concurrency: 20,
  },
  'post-class': {
    attempts: 3,
    backoff: { type: 'exponential', delay: 10000 },
    concurrency: 2,
  },
  'review-rating': {
    attempts: 5,
    backoff: { type: 'fixed', delay: 1000 },
    concurrency: 10,
  },
  reconcile: {
    attempts: 1,
    backoff: undefined,
    concurrency: 1,
  },
}
