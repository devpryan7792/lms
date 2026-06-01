/**
 * /api/uploads — direct-to-MinIO upload helpers.
 *
 * Pattern:
 *   1. Client POSTs /init with the lessonId + content metadata.
 *      Backend validates ownership + lesson type and returns a 1-hour
 *      presigned PUT URL pointed at `videos-raw/{lessonId}.{ext}` or
 *      `pdfs/{lessonId}.pdf`.
 *   2. Client PUTs the file body directly to MinIO (bypasses the
 *      backend so it doesn't proxy GBs of video).
 *   3. Client POSTs /complete to signal the upload finished.
 *      - For VIDEO: lesson.status -> PROCESSING, video-processing
 *        BullMQ job enqueued. The worker (apps/backend/src/worker.ts)
 *        flips to READY once HLS is generated.
 *      - For PDF: lesson.status -> READY (no transcoding); contentUrl
 *        is set to the PDF key.
 *
 * Why presigned PUT and not multipart: portfolio scope. MinIO accepts
 * single-PUT uploads up to 5 GiB which is comfortably above any sane
 * teaching video. Multipart/resumable can be layered on later without
 * changing this API contract.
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
  deletePrefix,
  presignedPutUrl,
  type BucketName,
} from '../lib/minio.js'
import { videoQueue } from '../lib/queues.js'

const uploads = new Hono()

// ─── Schemas ────────────────────────────────────────────────────────────

const VideoInitSchema = z.object({
  filename: z.string().min(1).max(200),
  contentType: z
    .string()
    .min(1)
    .refine((v) => v.startsWith('video/'), {
      message: 'contentType must be video/*',
    }),
  sizeBytes: z.number().int().positive().max(5 * 1024 ** 3), // 5 GiB
})

const PdfInitSchema = z.object({
  filename: z.string().min(1).max(200),
  sizeBytes: z.number().int().positive().max(200 * 1024 ** 2), // 200 MiB
})

// ─── Helpers ───────────────────────────────────────────────────────────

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

function videoExtFromContentType(contentType: string): string {
  // mp4 / webm / ogg / quicktime → keep a normalized extension on the raw
  // object so ffmpeg picks the right demuxer. Anything else gets .bin
  // (ffmpeg auto-detects from header content).
  if (contentType === 'video/mp4') return 'mp4'
  if (contentType === 'video/webm') return 'webm'
  if (contentType === 'video/ogg') return 'ogv'
  if (contentType === 'video/quicktime') return 'mov'
  return 'bin'
}

// ─── Video upload init ─────────────────────────────────────────────────

uploads.post(
  '/lessons/:lessonId/video/init',
  requireRole('instructors'),
  zValidator('json', VideoInitSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const lessonId = c.req.param('lessonId')
    const lesson = await loadOwnedLesson(lessonId, dbUser.id)
    if (lesson.type !== 'VIDEO') {
      throw new HTTPException(400, {
        message: `Lesson type is ${lesson.type}; cannot upload a video`,
      })
    }

    const { contentType, sizeBytes, filename } = c.req.valid('json')
    const ext = videoExtFromContentType(contentType)
    const rawKey = `${lessonId}.${ext}`
    const bucket: BucketName = BUCKETS.VIDEOS_RAW

    const url = await presignedPutUrl(bucket, rawKey, contentType, 3600)
    return c.json({
      uploadUrl: url,
      bucket,
      key: rawKey,
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      expectedSizeBytes: sizeBytes,
      originalFilename: filename,
    })
  },
)

// ─── Video upload complete ─────────────────────────────────────────────

uploads.post(
  '/lessons/:lessonId/video/complete',
  requireRole('instructors'),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const lessonId = c.req.param('lessonId')
    const lesson = await loadOwnedLesson(lessonId, dbUser.id)
    if (lesson.type !== 'VIDEO') {
      throw new HTTPException(400, { message: 'Lesson is not VIDEO type' })
    }

    // If a previous HLS bundle exists (re-upload), wipe it so the
    // worker writes into a clean prefix.
    if (lesson.hlsPath) {
      await deletePrefix(BUCKETS.VIDEOS_HLS, `${lessonId}/`)
    }

    const updated = await prisma.lesson.update({
      where: { id: lessonId },
      data: {
        status: 'PROCESSING',
        // Clear stale paths until the worker fills them in.
        hlsPath: null,
        thumbnailUrl: null,
        durationSeconds: null,
      },
    })

    await videoQueue().add('process-video', {
      lessonId,
      // The worker scans for any extension under videos-raw/{lessonId}.*
      // so we don't have to thread the raw key through the queue payload.
    })

    return c.json({ id: updated.id, status: updated.status })
  },
)

// ─── PDF upload init ───────────────────────────────────────────────────

uploads.post(
  '/lessons/:lessonId/pdf/init',
  requireRole('instructors'),
  zValidator('json', PdfInitSchema),
  async (c) => {
    const dbUser = await getOrCreateDbUser(c)
    const lessonId = c.req.param('lessonId')
    const lesson = await loadOwnedLesson(lessonId, dbUser.id)
    if (lesson.type !== 'PDF') {
      throw new HTTPException(400, { message: 'Lesson is not PDF type' })
    }

    const { sizeBytes, filename } = c.req.valid('json')
    const key = `${lessonId}.pdf`
    const bucket: BucketName = BUCKETS.PDFS

    const url = await presignedPutUrl(bucket, key, 'application/pdf', 3600)
    return c.json({
      uploadUrl: url,
      bucket,
      key,
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      expectedSizeBytes: sizeBytes,
      originalFilename: filename,
    })
  },
)

uploads.post('/lessons/:lessonId/pdf/complete', requireRole('instructors'), async (c) => {
  const dbUser = await getOrCreateDbUser(c)
  const lessonId = c.req.param('lessonId')
  const lesson = await loadOwnedLesson(lessonId, dbUser.id)
  if (lesson.type !== 'PDF') {
    throw new HTTPException(400, { message: 'Lesson is not PDF type' })
  }
  const key = `${lessonId}.pdf`
  const updated = await prisma.lesson.update({
    where: { id: lessonId },
    data: { contentUrl: key, status: 'READY' },
  })
  return c.json({ id: updated.id, status: updated.status })
})

export default uploads
