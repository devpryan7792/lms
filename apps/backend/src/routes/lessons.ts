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
import {
  BUCKETS,
  downloadObjectStream,
  presignedGetUrl,
} from '../lib/minio.js'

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

/**
 * Player access check.
 *
 * A user can watch a lesson if any of these are true:
 *   - They are the course instructor (preview / verify upload)
 *   - The lesson is flagged isPreview
 *   - They have an active Enrollment row for the parent course
 *
 * Returns the lesson + the user's enrollment (if any) so callers can
 * persist progress without a second query.
 */
async function loadLessonForAccess(lessonId: string, viewerId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { section: { include: { course: true } } },
  })
  if (!lesson) throw new HTTPException(404, { message: 'Lesson not found' })

  const course = lesson.section.course
  const isOwner = course.instructorId === viewerId
  if (isOwner) {
    return { lesson, enrollment: null, reason: 'owner' as const }
  }
  if (lesson.isPreview) {
    return { lesson, enrollment: null, reason: 'preview' as const }
  }
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId: viewerId, courseId: course.id } },
  })
  if (!enrollment) {
    throw new HTTPException(403, { message: 'You are not enrolled in this course' })
  }
  return { lesson, enrollment, reason: 'enrolled' as const }
}

function readableToString(stream: import('node:stream').Readable): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    stream.on('data', (c: Buffer | string) =>
      chunks.push(typeof c === 'string' ? Buffer.from(c) : c),
    )
    stream.on('error', reject)
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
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
    section: {
      id: lesson.section.id,
      title: lesson.section.title,
      course: {
        id: lesson.section.course.id,
        title: lesson.section.course.title,
        slug: lesson.section.course.slug,
      },
    },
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

// ─── Player endpoints ──────────────────────────────────────────────────
//
// These do not require requireRole — students need them too. They run
// inside the /api/lessons/* mount which already has authMiddleware, so
// any caller has a valid JWT. Per-resource access is enforced by
// loadLessonForAccess (owner | preview | enrolled).

/**
 * GET /api/lessons/:id/player
 * Returns the lesson body the player needs. For VIDEO this includes a
 * URL pointing back at /api/lessons/:id/playlist.m3u8 — the player
 * fetches that and gets a playlist whose segments are presigned MinIO
 * URLs (regenerated per request, never cached, per AGENTS.md).
 */
lessons.get('/:id/player', async (c) => {
  const me = await getOrCreateDbUser(c)
  const { lesson, enrollment, reason } = await loadLessonForAccess(
    c.req.param('id'),
    me.id,
  )

  let pdfUrl: string | null = null
  if (lesson.type === 'PDF' && lesson.contentUrl) {
    pdfUrl = await presignedGetUrl(BUCKETS.PDFS, lesson.contentUrl, 3600)
  }

  const progress =
    enrollment !== null
      ? await prisma.lessonProgress.findUnique({
          where: {
            enrollmentId_lessonId: {
              enrollmentId: enrollment.id,
              lessonId: lesson.id,
            },
          },
        })
      : null

  return c.json({
    id: lesson.id,
    sectionId: lesson.sectionId,
    title: lesson.title,
    type: lesson.type,
    status: lesson.status,
    durationSeconds: lesson.durationSeconds,
    contentText: lesson.type === 'TEXT' ? lesson.contentText : null,
    pdfUrl,
    hlsPlaylistUrl:
      lesson.type === 'VIDEO' && lesson.hlsPath
        ? `/api/lessons/${lesson.id}/playlist.m3u8`
        : null,
    thumbnailUrl: lesson.thumbnailUrl,
    access: reason,
    progress: progress
      ? {
          watchedSeconds: progress.watchedSeconds,
          completed: progress.completed,
        }
      : { watchedSeconds: 0, completed: false },
  })
})

/**
 * GET /api/lessons/:id/playlist.m3u8
 *
 * Downloads the HLS playlist for the lesson from MinIO and rewrites
 * each segment line into an absolute presigned URL pointing straight
 * at MinIO. hls.js fetches the segments directly.
 *
 * The playlist itself is never cached (returns Cache-Control: no-store)
 * because the embedded URLs expire in an hour.
 */
lessons.get('/:id/playlist.m3u8', async (c) => {
  const me = await getOrCreateDbUser(c)
  const { lesson } = await loadLessonForAccess(c.req.param('id'), me.id)
  if (lesson.type !== 'VIDEO') {
    throw new HTTPException(400, { message: 'Lesson is not a video' })
  }
  if (!lesson.hlsPath || lesson.status !== 'READY') {
    throw new HTTPException(409, {
      message: `Video is ${lesson.status.toLowerCase()} — try again shortly`,
    })
  }

  const prefix = lesson.hlsPath.endsWith('/') ? lesson.hlsPath : `${lesson.hlsPath}/`
  const playlistKey = `${prefix}index.m3u8`
  const stream = await downloadObjectStream(BUCKETS.VIDEOS_HLS, playlistKey)
  const original = await readableToString(stream)

  // Sign every line that doesn't start with '#'. Lines that already
  // look absolute are left alone — defensive against a future encoder
  // that emits absolute URLs.
  const rewritten = await Promise.all(
    original.split(/\r?\n/).map(async (line) => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) return line
      if (/^https?:\/\//i.test(trimmed)) return line
      const segmentKey = `${prefix}${trimmed}`
      const url = await presignedGetUrl(BUCKETS.VIDEOS_HLS, segmentKey, 3600)
      return url
    }),
  )

  return new Response(rewritten.join('\n'), {
    status: 200,
    headers: {
      'content-type': 'application/vnd.apple.mpegurl',
      'cache-control': 'no-store',
    },
  })
})

/**
 * POST /api/lessons/:id/progress  { watchedSeconds, completed? }
 *
 * Idempotent upsert. Only stores progress for enrolled viewers — the
 * owner and preview-mode viewers don't accumulate rows.
 *
 * The Course.progressPercent recompute is a simple lessons-watched /
 * lessons-total. Cheap enough to do inline; if it becomes a hotspot it
 * can be moved behind a BullMQ job in a later PR.
 */
const ProgressSchema = z.object({
  watchedSeconds: z.number().int().nonnegative().max(60 * 60 * 24),
  completed: z.boolean().optional(),
})

lessons.post('/:id/progress', zValidator('json', ProgressSchema), async (c) => {
  const me = await getOrCreateDbUser(c)
  const { lesson, enrollment, reason } = await loadLessonForAccess(
    c.req.param('id'),
    me.id,
  )
  if (reason !== 'enrolled' || !enrollment) {
    // Owner & preview viewers don't accrue progress rows.
    return c.json({ ok: true, persisted: false })
  }

  const body = c.req.valid('json')
  const existing = await prisma.lessonProgress.findUnique({
    where: {
      enrollmentId_lessonId: {
        enrollmentId: enrollment.id,
        lessonId: lesson.id,
      },
    },
  })

  // Monotonic — never let a stray "0" beat rewind progress.
  const watchedSeconds = Math.max(existing?.watchedSeconds ?? 0, body.watchedSeconds)
  const newCompleted =
    body.completed ??
    existing?.completed ??
    (lesson.durationSeconds !== null &&
      watchedSeconds >= Math.floor(lesson.durationSeconds * 0.9))

  await prisma.lessonProgress.upsert({
    where: {
      enrollmentId_lessonId: {
        enrollmentId: enrollment.id,
        lessonId: lesson.id,
      },
    },
    create: {
      enrollmentId: enrollment.id,
      lessonId: lesson.id,
      watchedSeconds,
      completed: newCompleted,
    },
    update: {
      watchedSeconds,
      completed: newCompleted,
    },
  })

  // Recompute the cached enrollment.progressPercent.
  const [totalLessons, completedLessons] = await Promise.all([
    prisma.lesson.count({
      where: { section: { courseId: lesson.section.courseId } },
    }),
    prisma.lessonProgress.count({
      where: { enrollmentId: enrollment.id, completed: true },
    }),
  ])
  const percent = totalLessons === 0 ? 0 : (completedLessons / totalLessons) * 100
  await prisma.enrollment.update({
    where: { id: enrollment.id },
    data: {
      progressPercent: percent,
      completedAt: percent >= 100 ? new Date() : null,
    },
  })

  return c.json({ ok: true, persisted: true, watchedSeconds: body.watchedSeconds })
})

export default lessons
