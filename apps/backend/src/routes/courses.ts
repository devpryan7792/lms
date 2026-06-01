/**
 * /api/courses — Course CRUD + section CRUD.
 *
 * Public:
 *   GET    /                           list published courses (paginated)
 *   GET    /:idOrSlug                  course detail (sections + lessons)
 *
 * Instructor (requires 'instructors' role + ownership):
 *   GET    /mine                       courses owned by the caller
 *   POST   /                           create draft course
 *   PATCH  /:id                        update fields / publish
 *   DELETE /:id                        delete course (cascade)
 *   POST   /:id/sections               create section
 *   PATCH  /:id/sections/:sectionId    update section
 *   DELETE /:id/sections/:sectionId    delete section
 *   POST   /:id/sections/reorder       reorder sections
 *
 * Slug strategy: auto-generated from title, suffixed with cuid fragment on
 * collision. Per AGENTS.md, all input is Zod-validated and all DB access
 * goes through prisma.
 *
 * Search index updates (`search-index` BullMQ job) are wired in PR 7.
 * For now publishing a course just flips the `status` column.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { Prisma } from '@lms/db'
import { prisma } from '../lib/prisma.js'
import { getOrCreateDbUser } from '../lib/dbUser.js'
import { searchIndexQueue } from '../lib/queues.js'
import {
  authMiddleware,
  optionalAuthMiddleware,
  requireRole,
} from '../middleware/auth.js'

/**
 * Fire-and-forget search index enqueue. We never block the HTTP response on
 * Redis being up — if the publish toggle succeeds but the enqueue fails,
 * the reconcile cron picks it up within 30 minutes.
 */
function enqueueSearch(
  courseId: string,
  action: 'upsert' | 'delete',
): void {
  void searchIndexQueue()
    .add('search-index', { courseId, action })
    .catch((err) => {
      console.error('[courses] search-index enqueue failed', err)
    })
}

const courses = new Hono()

// ─── Schemas ────────────────────────────────────────────────────────────

const CourseLevelSchema = z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'])
const CourseStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED'])

const ListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  perPage: z.coerce.number().int().positive().max(50).default(20),
  category: z.string().optional(),
  level: CourseLevelSchema.optional(),
  q: z.string().optional(), // simple title contains; Typesense replaces this in PR 7
})

const CreateCourseSchema = z.object({
  title: z.string().min(3).max(120),
  description: z.string().min(10).max(5000),
  categoryId: z.string().cuid().optional(),
  level: CourseLevelSchema.optional(),
  language: z.string().min(2).max(40).optional(),
  priceCents: z.number().int().nonnegative().max(100_000_00).optional(),
  isFree: z.boolean().optional(),
})

const UpdateCourseSchema = CreateCourseSchema.partial().extend({
  thumbnailUrl: z.string().url().optional(),
  status: CourseStatusSchema.optional(),
})

const CreateSectionSchema = z.object({
  title: z.string().min(1).max(120),
  position: z.number().int().nonnegative().optional(),
})

const UpdateSectionSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  position: z.number().int().nonnegative().optional(),
})

const ReorderSectionsSchema = z.object({
  sectionIds: z.array(z.string().cuid()).min(1),
})

// ─── Helpers ────────────────────────────────────────────────────────────

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

async function uniqueSlug(base: string): Promise<string> {
  const candidate = slugify(base) || 'course'
  const existing = await prisma.course.findUnique({ where: { slug: candidate } })
  if (!existing) return candidate
  // Suffix with short random fragment to avoid collisions.
  return `${candidate}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Loads a course by id and throws 404 if missing. When `requireOwnerId`
 * is provided, additionally enforces ownership (403 otherwise).
 */
async function loadOwnedCourse(id: string, requireOwnerId: string) {
  const course = await prisma.course.findUnique({ where: { id } })
  if (!course) {
    throw new HTTPException(404, { message: 'Course not found' })
  }
  if (course.instructorId !== requireOwnerId) {
    throw new HTTPException(403, { message: 'You do not own this course' })
  }
  return course
}

// ─── Public: list / detail ─────────────────────────────────────────────

courses.get('/', zValidator('query', ListQuerySchema), async (c) => {
  const { page, perPage, category, level, q } = c.req.valid('query')
  const where: Prisma.CourseWhereInput = { status: 'PUBLISHED' }
  if (category) where.category = { slug: category }
  if (level) where.level = level
  if (q) where.title = { contains: q, mode: 'insensitive' }

  const [total, rows] = await prisma.$transaction([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where,
      include: { instructor: true, category: true },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * perPage,
      take: perPage,
    }),
  ])

  return c.json({
    data: rows.map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      thumbnailUrl: r.thumbnailUrl,
      instructorName: r.instructor.name,
      instructorId: r.instructorId,
      category: r.category?.name ?? null,
      level: r.level,
      language: r.language,
      priceCents: r.priceCents,
      isFree: r.isFree,
      averageRating: r.averageRating,
      enrollmentCount: r.enrollmentCount,
      isFeatured: r.isFeatured,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    page,
    perPage,
    totalPages: Math.ceil(total / perPage) || 1,
  })
})

/**
 * GET /:idOrSlug — accepts either a cuid OR a slug. Returns 404 if
 * not found OR if the course is DRAFT and the caller is not the owner.
 */
courses.get('/:idOrSlug', optionalAuthMiddleware, async (c) => {
  const key = c.req.param('idOrSlug')
  const course = await prisma.course.findFirst({
    where: { OR: [{ id: key }, { slug: key }] },
    include: {
      instructor: true,
      category: true,
      sections: {
        orderBy: { position: 'asc' },
        include: {
          lessons: {
            orderBy: { position: 'asc' },
          },
        },
      },
      _count: { select: { reviews: true } },
    },
  })
  if (!course) {
    throw new HTTPException(404, { message: 'Course not found' })
  }

  // DRAFT / ARCHIVED courses are visible only to the owner.
  const auth = c.get('user') as { id: string; groups: string[] } | undefined
  if (course.status !== 'PUBLISHED') {
    const dbUser = auth ? await getOrCreateDbUser(c) : null
    if (!dbUser || course.instructorId !== dbUser.id) {
      throw new HTTPException(404, { message: 'Course not found' })
    }
  }

  // Enrollment lookup is cheap (single indexed row); only run it for
  // authenticated viewers. PAID enrollment writes still wait on PR 8.
  let isEnrolled = false
  if (auth) {
    const me = await getOrCreateDbUser(c)
    const row = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: me.id, courseId: course.id } },
      select: { id: true },
    })
    isEnrolled = Boolean(row)
  }

  return c.json({
    id: course.id,
    title: course.title,
    slug: course.slug,
    description: course.description,
    thumbnailUrl: course.thumbnailUrl,
    instructorName: course.instructor.name,
    instructorId: course.instructorId,
    category: course.category?.name ?? null,
    level: course.level,
    language: course.language,
    priceCents: course.priceCents,
    isFree: course.isFree,
    averageRating: course.averageRating,
    enrollmentCount: course.enrollmentCount,
    isFeatured: course.isFeatured,
    status: course.status,
    createdAt: course.createdAt.toISOString(),
    sections: course.sections.map((s) => ({
      id: s.id,
      title: s.title,
      position: s.position,
      lessons: s.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        position: l.position,
        type: l.type,
        durationSeconds: l.durationSeconds,
        isPreview: l.isPreview,
        status: l.status,
      })),
    })),
    isEnrolled,
    reviewCount: course._count.reviews,
  })
})

// ─── Instructor: own listings ──────────────────────────────────────────

courses.get('/mine/list', authMiddleware, requireRole('instructors'), async (c) => {
  const dbUser = await getOrCreateDbUser(c)
  const rows = await prisma.course.findMany({
    where: { instructorId: dbUser.id },
    orderBy: { createdAt: 'desc' },
    include: { category: true },
  })
  return c.json({
    data: rows.map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      thumbnailUrl: r.thumbnailUrl,
      category: r.category?.name ?? null,
      level: r.level,
      language: r.language,
      priceCents: r.priceCents,
      isFree: r.isFree,
      averageRating: r.averageRating,
      enrollmentCount: r.enrollmentCount,
      isFeatured: r.isFeatured,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
  })
})

// ─── Instructor: create / update / delete ─────────────────────────────

courses.post(
  '/',
  authMiddleware,
  requireRole('instructors'),
  zValidator('json', CreateCourseSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const body = c.req.valid('json')
    const slug = await uniqueSlug(body.title)

    const created = await prisma.course.create({
      data: {
        instructorId: dbUser.id,
        title: body.title,
        slug,
        description: body.description,
        categoryId: body.categoryId,
        level: body.level ?? 'BEGINNER',
        language: body.language ?? 'English',
        priceCents: body.priceCents ?? 0,
        isFree: body.isFree ?? false,
        status: 'DRAFT',
      },
    })
    return c.json({ id: created.id, slug: created.slug }, 201)
  },
)

courses.patch(
  '/:id',
  authMiddleware,
  requireRole('instructors'),
  zValidator('json', UpdateCourseSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const id = c.req.param('id')
    await loadOwnedCourse(id, dbUser.id)
    const body = c.req.valid('json')

    const updated = await prisma.course.update({
      where: { id },
      data: {
        ...(body.title !== undefined && { title: body.title }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.categoryId !== undefined && { categoryId: body.categoryId }),
        ...(body.level !== undefined && { level: body.level }),
        ...(body.language !== undefined && { language: body.language }),
        ...(body.priceCents !== undefined && { priceCents: body.priceCents }),
        ...(body.isFree !== undefined && { isFree: body.isFree }),
        ...(body.thumbnailUrl !== undefined && { thumbnailUrl: body.thumbnailUrl }),
        ...(body.status !== undefined && { status: body.status }),
      },
    })

    // Always enqueue. The worker decides upsert vs delete based on the
    // course's *current* status — so transitioning a course out of
    // PUBLISHED safely tombstones the Typesense doc.
    enqueueSearch(updated.id, 'upsert')
    return c.json({ id: updated.id, status: updated.status })
  },
)

courses.delete('/:id', authMiddleware, requireRole('instructors'), async (c) => {
  const dbUser = await getOrCreateDbUser(c)
  const id = c.req.param('id')
  await loadOwnedCourse(id, dbUser.id)
  await prisma.course.delete({ where: { id } })
  enqueueSearch(id, 'delete')
  return c.body(null, 204)
})

// ─── Instructor: section CRUD ──────────────────────────────────────────

courses.post(
  '/:id/sections',
  authMiddleware,
  requireRole('instructors'),
  zValidator('json', CreateSectionSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const id = c.req.param('id')
    await loadOwnedCourse(id, dbUser.id)
    const body = c.req.valid('json')

    // Default position = current count → append at the end.
    const count = await prisma.courseSection.count({ where: { courseId: id } })
    const section = await prisma.courseSection.create({
      data: {
        courseId: id,
        title: body.title,
        position: body.position ?? count,
      },
    })
    return c.json(
      { id: section.id, title: section.title, position: section.position },
      201,
    )
  },
)

courses.patch(
  '/:id/sections/:sectionId',
  authMiddleware,
  requireRole('instructors'),
  zValidator('json', UpdateSectionSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const { id, sectionId } = c.req.param()
    await loadOwnedCourse(id, dbUser.id)
    const section = await prisma.courseSection.findUnique({
      where: { id: sectionId },
    })
    if (!section || section.courseId !== id) {
      throw new HTTPException(404, { message: 'Section not found' })
    }
    const body = c.req.valid('json')
    const updated = await prisma.courseSection.update({
      where: { id: sectionId },
      data: body,
    })
    return c.json({
      id: updated.id,
      title: updated.title,
      position: updated.position,
    })
  },
)

courses.delete(
  '/:id/sections/:sectionId',
  authMiddleware,
  requireRole('instructors'),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const { id, sectionId } = c.req.param()
    await loadOwnedCourse(id, dbUser.id)
    const section = await prisma.courseSection.findUnique({
      where: { id: sectionId },
    })
    if (!section || section.courseId !== id) {
      throw new HTTPException(404, { message: 'Section not found' })
    }
    await prisma.courseSection.delete({ where: { id: sectionId } })
    return c.body(null, 204)
  },
)

courses.post(
  '/:id/sections/reorder',
  authMiddleware,
  requireRole('instructors'),
  zValidator('json', ReorderSectionsSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const id = c.req.param('id')
    await loadOwnedCourse(id, dbUser.id)
    const { sectionIds } = c.req.valid('json')

    const owned = await prisma.courseSection.findMany({
      where: { courseId: id, id: { in: sectionIds } },
      select: { id: true },
    })
    if (owned.length !== sectionIds.length) {
      throw new HTTPException(400, {
        message: 'sectionIds contains entries not in this course',
      })
    }

    await prisma.$transaction(
      sectionIds.map((sectionId, position) =>
        prisma.courseSection.update({ where: { id: sectionId }, data: { position } }),
      ),
    )
    return c.body(null, 204)
  },
)

export default courses
