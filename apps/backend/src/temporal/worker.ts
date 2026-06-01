/**
 * Temporal worker.
 *
 * Started from the same `src/worker.ts` process as the BullMQ workers.
 * Hosts both the activities (real I/O) and the workflows (orchestration).
 *
 * Task queue name: `lms-enrollment`. The /api/payments route starts a
 * workflow on this queue when a PaymentIntent succeeds.
 */
import { NativeConnection, Worker } from '@temporalio/worker'
import * as activities from './activities.js'
import { env } from '../lib/env.js'

export const ENROLLMENT_TASK_QUEUE = 'lms-enrollment'

export async function startTemporalWorker(): Promise<Worker> {
  const connection = await NativeConnection.connect({
    address: env().TEMPORAL_HOST,
  })
  const worker = await Worker.create({
    connection,
    taskQueue: ENROLLMENT_TASK_QUEUE,
    // Workflows are bundled at runtime from this file path.
    workflowsPath: new URL('./workflows.js', import.meta.url).pathname,
    activities,
  })
  void worker.run()
  return worker
}
