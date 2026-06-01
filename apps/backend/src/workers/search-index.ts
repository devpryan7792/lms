/**
 * `search-index` BullMQ processor + `reconcile` cron handler.
 *
 * Per AGENTS.md "Search Rules":
 *   - All user-facing search goes through Typesense.
 *   - Postgres is source of truth; this worker projects the Course table
 *     into the `courses` Typesense collection.
 *   - A reconcile cron runs every 30 min to catch any missed/lost events.
 *
 * Per AGENTS.md "Background Job Rules":
 *   - Heavy lifting belongs in workers, not in route handlers. The
 *     /api/courses publish flow only enqueues a job; the actual upsert
 *     happens here.
 */
import type { Job } from 'bullmq'
import type { SearchIndexJob, ReconcileJob } from '@lms/types'
import { prisma } from '../lib/prisma.js'
import {
  TYPESENSE_COLLECTIONS,
  ensureCoursesCollection,
  typesense,
  type CourseSearchDoc,
} from '../lib/typesense.js'
import { Sentry } from '../lib/sentry.js'

async function courseToDoc(courseId: string): Promise<CourseSearchDoc | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      instructor: { select: { id: true, name: true } },
      category: { select: { name: true } },
    },
  })
  if (!course) return null

  return {
    id: course.id,
    title: course.title,
    description: course.description,
    slug: course.slug,
    instructorName: course.instructor.name,
    instructorId: course.instructor.id,
    category: course.category?.name ?? undefined,
    level: course.level,
    language: course.language,
    priceCents: course.priceCents,
    isFree: course.isFree,
    averageRating: course.averageRating,
    enrollmentCount: course.enrollmentCount,
    thumbnailUrl: course.thumbnailUrl ?? undefined,
    createdAt: Math.floor(course.createdAt.getTime() / 1000),
  }
}

/**
 * Handle one search-index job: upsert a PUBLISHED course, delete anything
 * else (DRAFT / ARCHIVED / row-missing).
 */
export async function processSearchIndexJob(
  job: Job<SearchIndexJob>,
): Promise<void> {
  await ensureCoursesCollection()
  const ts = typesense()
  const { courseId, action } = job.data

  if (action === 'delete') {
    await safeDelete(ts, courseId)
    return
  }

  const doc = await courseToDoc(courseId)
  if (!doc) {
    await safeDelete(ts, courseId)
    return
  }

  // Per AGENTS.md only PUBLISHED courses should be searchable.
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { status: true },
  })
  if (course?.status !== 'PUBLISHED') {
    await safeDelete(ts, courseId)
    return
  }

  await ts
    .collections(TYPESENSE_COLLECTIONS.COURSES)
    .documents()
    .upsert(doc)
}

async function safeDelete(
  ts: ReturnType<typeof typesense>,
  id: string,
): Promise<void> {
  try {
    await ts
      .collections(TYPESENSE_COLLECTIONS.COURSES)
      .documents(id)
      .delete()
  } catch (err) {
    const e = err as { httpStatus?: number }
    if (e.httpStatus !== 404) {
      Sentry.captureException(err, {
        extra: { stage: 'search-index.delete', courseId: id },
      })
      throw err
    }
  }
}

/**
 * Reconcile job — re-projects every PUBLISHED course into Typesense and
 * deletes any orphaned documents. Cheap at portfolio scale; chunk-paginated
 * to stay sane if the catalog grows.
 */
export async function processReconcileJob(
  _job: Job<ReconcileJob>,
): Promise<void> {
  await ensureCoursesCollection()
  const ts = typesense()

  const pageSize = 200
  let cursor: string | undefined
  const liveIds = new Set<string>()

  // ── Re-upsert every PUBLISHED course ──────────────────────────
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const page = await prisma.course.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { id: 'asc' },
      take: pageSize,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        instructor: { select: { id: true, name: true } },
        category: { select: { name: true } },
      },
    })
    if (page.length === 0) break

    const docs: CourseSearchDoc[] = page.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      slug: c.slug,
      instructorName: c.instructor.name,
      instructorId: c.instructor.id,
      category: c.category?.name ?? undefined,
      level: c.level,
      language: c.language,
      priceCents: c.priceCents,
      isFree: c.isFree,
      averageRating: c.averageRating,
      enrollmentCount: c.enrollmentCount,
      thumbnailUrl: c.thumbnailUrl ?? undefined,
      createdAt: Math.floor(c.createdAt.getTime() / 1000),
    }))

    for (const d of docs) liveIds.add(d.id)

    // Typesense supports a JSONL bulk import endpoint.
    await ts
      .collections(TYPESENSE_COLLECTIONS.COURSES)
      .documents()
      .import(docs, { action: 'upsert' })

    if (page.length < pageSize) break
    cursor = page[page.length - 1]?.id
  }

  // ── Sweep deleted/unpublished docs out of Typesense ───────────
  // Pull a thin projection of every doc currently in the index and
  // delete anything whose id is no longer in `liveIds`.
  try {
    let exportPage = 1
    const exportPageSize = 250
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const result = await ts
        .collections(TYPESENSE_COLLECTIONS.COURSES)
        .documents()
        .search({
          q: '*',
          query_by: 'title',
          per_page: exportPageSize,
          page: exportPage,
          include_fields: 'id',
        })
      const hits = result.hits ?? []
      if (hits.length === 0) break
      for (const hit of hits) {
        const id = (hit.document as { id?: string }).id
        if (id && !liveIds.has(id)) await safeDelete(ts, id)
      }
      if (hits.length < exportPageSize) break
      exportPage += 1
    }
  } catch (err) {
    Sentry.captureException(err, { extra: { stage: 'reconcile.sweep' } })
  }
}
