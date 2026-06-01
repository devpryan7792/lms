/**
 * BullMQ queue factory.
 *
 * Per AGENTS.md "Background Job Rules":
 *   - All async work goes through these queues — never `setTimeout`.
 *   - Workers run in a separate process (`src/worker.ts`), not in the Hono server.
 *   - Push a job and return fast from route handlers.
 */
import { Queue } from 'bullmq'
import { QUEUES, QUEUE_CONFIG, type QueueName } from '@lms/types'
import { redisConnectionOptions } from './redis.js'

const queueCache = new Map<QueueName, Queue>()

function getOrCreateQueue<T = unknown>(name: QueueName): Queue<T> {
  let q = queueCache.get(name) as Queue<T> | undefined
  if (!q) {
    q = new Queue<T>(name, {
      connection: redisConnectionOptions(),
      defaultJobOptions: {
        attempts: QUEUE_CONFIG[name].attempts,
        backoff: QUEUE_CONFIG[name].backoff,
        removeOnComplete: { age: 60 * 60 * 24, count: 1000 }, // 24h
        removeOnFail: { age: 60 * 60 * 24 * 7 }, // 7 days
      },
    })
    queueCache.set(name, q as Queue)
  }
  return q
}

import type {
  NotificationJob,
  PostClassJob,
  ReconcileJob,
  ReviewRatingJob,
  SearchIndexJob,
  VideoProcessingJob,
} from '@lms/types'

export const videoQueue = (): Queue<VideoProcessingJob> =>
  getOrCreateQueue<VideoProcessingJob>(QUEUES.VIDEO_PROCESSING)

export const searchIndexQueue = (): Queue<SearchIndexJob> =>
  getOrCreateQueue<SearchIndexJob>(QUEUES.SEARCH_INDEX)

export const notificationQueue = (): Queue<NotificationJob> =>
  getOrCreateQueue<NotificationJob>(QUEUES.NOTIFICATIONS)

export const postClassQueue = (): Queue<PostClassJob> =>
  getOrCreateQueue<PostClassJob>(QUEUES.POST_CLASS)

export const reviewRatingQueue = (): Queue<ReviewRatingJob> =>
  getOrCreateQueue<ReviewRatingJob>(QUEUES.REVIEW_RATING)

export const reconcileQueue = (): Queue<ReconcileJob> =>
  getOrCreateQueue<ReconcileJob>(QUEUES.RECONCILE)
