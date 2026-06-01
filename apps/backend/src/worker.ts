/**
 * BullMQ + Temporal worker process.
 *
 * Per AGENTS.md "Background Job Rules": workers run in a separate process
 * from the HTTP server. This file is the entrypoint.
 *
 * Subsequent PRs register concrete handlers; PR 2 just wires the skeleton
 * (one log line per queue at startup, graceful shutdown).
 */
import './types/hono.js' // keep types module side-effect consistent

import { Worker } from 'bullmq'
import { QUEUES, QUEUE_CONFIG, type QueueName } from '@lms/types'

import { env } from './lib/env.js'
import { initSentry, Sentry } from './lib/sentry.js'
import { redisConnectionOptions } from './lib/redis.js'

initSentry()

const log = (msg: string): void => console.info(`[@lms/worker] ${msg}`)

const placeholderWorkers: Worker[] = []

function noopProcessor(name: string) {
  return async (): Promise<void> => {
    log(`[${name}] received job — no processor registered yet (added in later PR)`)
  }
}

function startWorker(name: QueueName): void {
  const cfg = QUEUE_CONFIG[name]
  const w = new Worker(name, noopProcessor(name), {
    connection: redisConnectionOptions(),
    concurrency: cfg.concurrency,
    // Disable auto-running when no concrete handler is provided.
    autorun: false,
  })
  w.on('failed', (job, err) => {
    Sentry.captureException(err, { extra: { queue: name, jobId: job?.id } })
  })
  placeholderWorkers.push(w)
  log(`ready: ${name} (concurrency ${cfg.concurrency})`)
}

for (const name of Object.values(QUEUES) as QueueName[]) {
  startWorker(name)
}

log(`worker process up (NODE_ENV=${env().NODE_ENV})`)

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  log(`received ${signal}, shutting down`)
  await Promise.allSettled(placeholderWorkers.map((w) => w.close()))
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
