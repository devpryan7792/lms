/**
 * /api/search — public Typesense proxy.
 *
 * Per AGENTS.md "Search Rules" the frontend never talks to Typesense
 * directly; the API key stays server-side and we shape the response into
 * a CourseListItem-ish payload that matches /api/courses for the UI's
 * sake.
 *
 * Endpoint:
 *   GET /api/search?q=…&category=…&level=…&isFree=…&sort=…&page=…&perPage=…
 *
 * Sort values: 'relevance' (default), 'popular', 'newest', 'rating'.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  TYPESENSE_COLLECTIONS,
  ensureCoursesCollection,
  typesense,
  type CourseSearchDoc,
} from '../lib/typesense.js'
import { Sentry } from '../lib/sentry.js'

const search = new Hono()

const SearchQuery = z.object({
  q: z.string().trim().max(200).optional().default(''),
  category: z.string().max(120).optional(),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional(),
  isFree: z.coerce.boolean().optional(),
  sort: z
    .enum(['relevance', 'popular', 'newest', 'rating'])
    .optional()
    .default('relevance'),
  page: z.coerce.number().int().positive().default(1),
  perPage: z.coerce.number().int().positive().max(50).default(20),
})

const SORT_BY: Record<
  z.infer<typeof SearchQuery>['sort'],
  string | undefined
> = {
  relevance: undefined,
  popular: 'enrollmentCount:desc',
  newest: 'createdAt:desc',
  rating: 'averageRating:desc',
}

search.get('/', zValidator('query', SearchQuery), async (c) => {
  const { q, category, level, isFree, sort, page, perPage } =
    c.req.valid('query')

  // Caller's first hit after a fresh deploy may pre-date the collection.
  // ensureCoursesCollection() is cheap once the collection exists.
  await ensureCoursesCollection()

  const filterParts: string[] = []
  if (category) filterParts.push(`category:=${escapeFilter(category)}`)
  if (level) filterParts.push(`level:=${escapeFilter(level)}`)
  if (typeof isFree === 'boolean') filterParts.push(`isFree:=${isFree}`)

  try {
    const result = await typesense()
      .collections<CourseSearchDoc>(TYPESENSE_COLLECTIONS.COURSES)
      .documents()
      .search({
        q: q.length === 0 ? '*' : q,
        query_by: 'title,description,instructorName,category',
        query_by_weights: '4,2,2,1',
        ...(filterParts.length > 0 && { filter_by: filterParts.join(' && ') }),
        ...(SORT_BY[sort] && { sort_by: SORT_BY[sort] }),
        per_page: perPage,
        page,
        facet_by: 'category,level,isFree',
      })

    const items = (result.hits ?? []).map((hit) => {
      const d = hit.document as CourseSearchDoc
      return {
        id: d.id,
        slug: d.slug,
        title: d.title,
        description: d.description,
        thumbnailUrl: d.thumbnailUrl ?? null,
        instructorName: d.instructorName,
        category: d.category ?? null,
        level: d.level,
        language: d.language,
        priceCents: d.priceCents,
        isFree: d.isFree,
        averageRating: d.averageRating,
        enrollmentCount: d.enrollmentCount,
      }
    })

    return c.json({
      items,
      total: result.found ?? 0,
      page,
      perPage,
      facets: (result.facet_counts ?? []).map((f) => ({
        field: f.field_name,
        counts: f.counts.map((b) => ({ value: b.value, count: b.count })),
      })),
    })
  } catch (err) {
    Sentry.captureException(err, { extra: { stage: 'search', q } })
    throw new HTTPException(503, {
      message: 'Search index unavailable — try again shortly',
    })
  }
})

/** Typesense filter values that contain spaces / commas must be quoted. */
function escapeFilter(v: string): string {
  if (/^[A-Za-z0-9_-]+$/.test(v)) return v
  return `\`${v.replace(/`/g, '\\`')}\``
}

export default search
