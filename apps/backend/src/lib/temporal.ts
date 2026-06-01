/**
 * Temporal client (for starting workflows from route handlers).
 *
 * Per AGENTS.md "Background Job Rules": the enrollment flow is a Temporal
 * workflow, NOT a BullMQ job. Use Temporal for anything that must never
 * partially complete.
 */
import { Client, Connection } from '@temporalio/client'
import { env } from './env.js'

let cached: Client | undefined

export async function temporalClient(): Promise<Client> {
  if (!cached) {
    const connection = await Connection.connect({ address: env().TEMPORAL_HOST })
    cached = new Client({ connection })
  }
  return cached
}
