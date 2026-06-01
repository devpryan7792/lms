/**
 * BullMQ + Temporal worker process.
 *
 * Per AGENTS.md "Background Job Rules": workers run in a separate process
 * from the HTTP server. This file is the entrypoint.
 *
 * Registered processors:
 *   - video-processing  -> processVideoJob (PR 5: ffmpeg HLS + thumbnail)
 *   - search-index      -> processSearchIndexJob (PR 7: Typesense upsert/delete)
 *   - reconcile         -> processReconcileJob   (PR 7: 30-min Typesense sweep)
 *
 * The other queues still mount with a noop processor until their owning
 * PR lands (notifications in PR 11, etc.).
 */
import './types/hono.js' // keep types module side-effect consistent

import { Worker, type Job } from 'bullmq'
import { QUEUES, QUEUE_CONFIG, type QueueName } from '@lms/types'

import { env } from './lib/env.js'
import { initSentry, Sentry } from './lib/sentry.js'
import { redisConnectionOptions } from './lib/redis.js'
import { processVideoJob } from './workers/video-processor.js'
import {
  processSearchIndexJob,
  processReconcileJob,
} from './workers/search-index.js'
import { ensureCoursesCollection } from './lib/typesense.js'
import { reconcileQueue } from './lib/queues.js'
import { startTemporalWorker } from './temporal/worker.js'

initSentry()

const log = (msg: string): void => console.info(`[@lms/worker] ${msg}`)

const startedWorkers: Worker[] = []

type Processor = (job: Job) => Promise<unknown>

function noopProcessor(name: string): Processor {
  return async (): Promise<void> => {
    log(`[${name}] received job — no processor registered yet (added in later PR)`)
  }
}

function attach(name: QueueName, processor: Processor, autorun: boolean): void {
  const cfg = QUEUE_CONFIG[name]
  const w = new Worker(name, processor, {
    connection: redisConnectionOptions(),
    concurrency: cfg.concurrency,
    autorun,
  })
  w.on('failed', (job, err) => {
    Sentry.captureException(err, { extra: { queue: name, jobId: job?.id } })
  })
  w.on('completed', (job) => {
    log(`[${name}] job ${job.id} completed`)
  })
  startedWorkers.push(w)
  log(`ready: ${name} (concurrency ${cfg.concurrency}, autorun=${autorun})`)
}

// ── Active processors ─────────────────────────────────────────────────
attach(QUEUES.VIDEO_PROCESSING, processVideoJob, true)
attach(QUEUES.SEARCH_INDEX, processSearchIndexJob, true)
attach(QUEUES.RECONCILE, processReconcileJob, true)

const ACTIVE: Set<QueueName> = new Set([
  QUEUES.VIDEO_PROCESSING,
  QUEUES.SEARCH_INDEX,
  QUEUES.RECONCILE,
])

// ── Placeholder processors (will be replaced in later PRs) ────────────
for (const name of Object.values(QUEUES) as QueueName[]) {
  if (ACTIVE.has(name)) continue
  attach(name, noopProcessor(name), false)
}

// ── First-boot: provision Typesense + schedule reconcile cron ─────────
void (async (): Promise<void> => {
  try {
    await ensureCoursesCollection()
    log('typesense: courses collection ready')

    // Repeat every 30 minutes. BullMQ dedupes via jobId.
    await reconcileQueue().add(
      'reconcile-typesense',
      {},
      {
        jobId: 'reconcile-typesense',
        repeat: { every: 30 * 60 * 1000 },
      },
    )
    log('reconcile: scheduled every 30m')

    await startTemporalWorker()
    log('temporal: enrollment worker started (task queue: lms-enrollment)')
  } catch (err) {
    Sentry.captureException(err, { extra: { stage: 'worker.bootstrap' } })
    console.error('[@lms/worker] bootstrap failed', err)
  }
})()

log(`worker process up (NODE_ENV=${env().NODE_ENV})`)

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  log(`received ${signal}, shutting down`)
  await Promise.allSettled(startedWorkers.map((w) => w.close()))
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
