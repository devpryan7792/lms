/**
 * Typesense client.
 *
 * Per AGENTS.md "Search Rules":
 *   - All user-facing search goes through Typesense (never `ILIKE`).
 *   - The `courses` collection is the search index; Postgres is source of truth.
 *   - Updates flow through a `search-index` BullMQ job.
 */
import { Client as TypesenseClient } from 'typesense'
import { env } from './env.js'

let cached: TypesenseClient | undefined

export function typesense(): TypesenseClient {
  if (!cached) {
    const { TYPESENSE_HOST, TYPESENSE_PORT, TYPESENSE_API_KEY } = env()
    cached = new TypesenseClient({
      nodes: [{ host: TYPESENSE_HOST, port: TYPESENSE_PORT, protocol: 'http' }],
      apiKey: TYPESENSE_API_KEY,
      connectionTimeoutSeconds: 5,
    })
  }
  return cached
}

export const TYPESENSE_COLLECTIONS = {
  COURSES: 'courses',
} as const
