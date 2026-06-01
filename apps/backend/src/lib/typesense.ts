/**
 * Typesense client + `courses` collection schema.
 *
 * Per AGENTS.md "Search Rules":
 *   - All user-facing search goes through Typesense (never `ILIKE`).
 *   - The `courses` collection is the search index; Postgres is source of truth.
 *   - Updates flow through a `search-index` BullMQ job.
 *
 * The schema below is the single source of truth. `ensureCoursesCollection()`
 * is idempotent — it creates the collection on first boot and is safe to run
 * on every worker startup.
 */
import { Client as TypesenseClient } from 'typesense'
import type { CollectionCreateSchema } from 'typesense/lib/Typesense/Collections.js'
import { env } from './env.js'
import { Sentry } from './sentry.js'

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

/**
 * Typesense schema for the `courses` collection.
 *
 * Field types map to Course/Category/Instructor columns in Postgres. The
 * `_id` field is set to Course.id so upserts are idempotent.
 */
export const coursesCollectionSchema: CollectionCreateSchema = {
  name: TYPESENSE_COLLECTIONS.COURSES,
  enable_nested_fields: false,
  fields: [
    { name: 'title', type: 'string', sort: true },
    { name: 'description', type: 'string' },
    { name: 'slug', type: 'string', facet: false },
    { name: 'instructorName', type: 'string', facet: true },
    { name: 'instructorId', type: 'string', facet: false },
    { name: 'category', type: 'string', facet: true, optional: true },
    { name: 'level', type: 'string', facet: true },
    { name: 'language', type: 'string', facet: true },
    { name: 'priceCents', type: 'int32', facet: true },
    { name: 'isFree', type: 'bool', facet: true },
    { name: 'averageRating', type: 'float', facet: false },
    { name: 'enrollmentCount', type: 'int32', facet: false },
    { name: 'thumbnailUrl', type: 'string', optional: true, index: false },
    { name: 'createdAt', type: 'int64', facet: false },
  ],
  default_sorting_field: 'enrollmentCount',
}

export type CourseSearchDoc = {
  id: string
  title: string
  description: string
  slug: string
  instructorName: string
  instructorId: string
  category?: string
  level: string
  language: string
  priceCents: number
  isFree: boolean
  averageRating: number
  enrollmentCount: number
  thumbnailUrl?: string | null
  createdAt: number
}

/**
 * Create the `courses` collection if it doesn't exist. Safe to call on
 * every worker boot — exits silently if the collection is already there.
 *
 * Throws on transport errors so the worker process fails fast on boot
 * (rather than silently never indexing anything).
 */
export async function ensureCoursesCollection(): Promise<void> {
  const ts = typesense()
  try {
    await ts.collections(TYPESENSE_COLLECTIONS.COURSES).retrieve()
    return // already exists
  } catch (err) {
    const e = err as { httpStatus?: number; message?: string }
    if (e.httpStatus !== 404) {
      Sentry.captureException(err, { extra: { stage: 'typesense.retrieve' } })
      throw err
    }
  }
  await ts.collections().create(coursesCollectionSchema)
}
