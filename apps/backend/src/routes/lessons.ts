/**
 * /api/lessons — Lesson CRUD.
 *
 * All routes require auth. Ownership is enforced via the parent course's
 * instructorId. Lesson types supported in this PR: TEXT, PDF, QUIZ.
 * VIDEO is added in PR 5 (chunked upload + ffmpeg/HLS worker). ASSIGNMENT
 * is added in a later PR.
 *
 *   POST   /sections/:sectionId         create lesson in section
 *   GET    /:id                         lesson (instructor or enrolled student)
 *   PATCH  /:id                         update lesson
 *   DELETE /:id                         delete lesson
 *   POST   /:id/reorder                 (deferred — handled at section level in PR 4)
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { getOrCreateDbUser } from '../lib/dbUser.js'
import { requireRole } from '../middleware/auth.js'

const lessons = new Hono()

// PR 5: VIDEO is now accepted. Newly created VIDEO/PDF lessons start
// in PENDING and flip to READY only after the upload-complete handler
// (PDF) or the video-processing worker (VIDEO) runs. ASSIGNMENT lands later.
const LessonTypeSchema = z.enum(['TEXT', 'PDF', 'QUIZ', 'VIDEO'])

const CreateLessonSchema = z.object({
  title: z.string().min(1).max(140),
  type: LessonTypeSchema,
  position: z.number().int().nonnegative().optional(),
  contentText: z.string().max(50_000).optional(),
  contentUrl: z.string().max(500).optional(), // MinIO object key for PDFs (uploaded via PR 5)
  isPreview: z.boolean().optional(),
})

const UpdateLessonSchema = z.object({
  title: z.string().min(1).max(140).optional(),
  position: z.number().int().nonnegative().optional(),
  contentText: z.string().max(50_000).optional(),
  contentUrl: z.string().max(500).optional(),
  isPreview: z.boolean().optional(),
})

/**
 * Walk lesson → section → course to enforce ownership.
 * Throws 404 if any link is missing, 403 if ownership fails.
 */
async function loadOwnedLesson(lessonId: string, ownerId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { section: { include: { course: true } } },
  })
  if (!lesson) throw new HTTPException(404, { message: 'Lesson not found' })
  if (lesson.section.course.instructorId !== ownerId) {
    throw new HTTPException(403, { message: 'You do not own this lesson' })
  }
  return lesson
}

// ─── Create ────────────────────────────────────────────────────────────

lessons.post(
  '/sections/:sectionId',
  requireRole('instructors'),
  zValidator('json', CreateLessonSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const sectionId = c.req.param('sectionId')
    const body = c.req.valid('json')

    const section = await prisma.courseSection.findUnique({
      where: { id: sectionId },
      include: { course: true },
    })
    if (!section) throw new HTTPException(404, { message: 'Section not found' })
    if (section.course.instructorId !== dbUser.id) {
      throw new HTTPException(403, { message: 'You do not own this section' })
    }

    const count = await prisma.lesson.count({ where: { sectionId } })

    const created = await prisma.lesson.create({
      data: {
        sectionId,
        title: body.title,
        type: body.type,
        position: body.position ?? count,
        contentText: body.contentText,
        contentUrl: body.contentUrl,
        isPreview: body.isPreview ?? false,
        // TEXT and QUIZ are immediately READY. VIDEO/PDF start PENDING
        // until the corresponding upload-complete handler / worker flips
        // them to READY.
        status: body.type === 'TEXT' || body.type === 'QUIZ' ? 'READY' : 'PENDING',
      },
    })
    return c.json(
      {
        id: created.id,
        title: created.title,
        type: created.type,
        position: created.position,
        status: created.status,
      },
      201,
    )
  },
)

// ─── Read (instructor only here; player route lands in PR 6) ─────────

lessons.get('/:id', requireRole('instructors'), async (c) => {
  const dbUser = await getOrCreateDbUser(c)
  const lesson = await loadOwnedLesson(c.req.param('id'), dbUser.id)
  return c.json({
    id: lesson.id,
    sectionId: lesson.sectionId,
    title: lesson.title,
    type: lesson.type,
    position: lesson.position,
    contentText: lesson.contentText,
    contentUrl: lesson.contentUrl,
    hlsPath: lesson.hlsPath,
    thumbnailUrl: lesson.thumbnailUrl,
    durationSeconds: lesson.durationSeconds,
    status: lesson.status,
    isPreview: lesson.isPreview,
  })
})

// ─── Update ────────────────────────────────────────────────────────────

lessons.patch(
  '/:id',
  requireRole('instructors'),
  zValidator('json', UpdateLessonSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const lesson = await loadOwnedLesson(c.req.param('id'), dbUser.id)
    const body = c.req.valid('json')
    const updated = await prisma.lesson.update({
      where: { id: lesson.id },
      data: {
        ...(body.title !== undefined && { title: body.title }),
        ...(body.position !== undefined && { position: body.position }),
        ...(body.contentText !== undefined && { contentText: body.contentText }),
        ...(body.contentUrl !== undefined && { contentUrl: body.contentUrl }),
        ...(body.isPreview !== undefined && { isPreview: body.isPreview }),
      },
    })
    return c.json({
      id: updated.id,
      title: updated.title,
      position: updated.position,
      status: updated.status,
    })
  },
)

// ─── Delete ────────────────────────────────────────────────────────────

lessons.delete('/:id', requireRole('instructors'), async (c) => {
  const dbUser = await getOrCreateDbUser(c)
  const lesson = await loadOwnedLesson(c.req.param('id'), dbUser.id)
  await prisma.lesson.delete({ where: { id: lesson.id } })
  return c.body(null, 204)
})

export default lessons
