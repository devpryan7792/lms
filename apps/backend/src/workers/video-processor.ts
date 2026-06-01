/**
 * video-processing BullMQ processor.
 *
 * Flow per AGENTS.md "File Upload & Storage Rules":
 *   1. The instructor uploaded a raw video directly to MinIO bucket
 *      `videos-raw/{lessonId}.{ext}` via a presigned PUT URL. The
 *      `POST /api/uploads/lessons/:id/video/complete` route enqueued
 *      one of these jobs and flipped lesson.status -> PROCESSING.
 *   2. This processor:
 *        a) Locates the raw object (lists `videos-raw/` for the
 *           lesson prefix so it doesn't have to thread an exact key
 *           through the payload).
 *        b) Downloads it to a tmp working dir.
 *        c) Runs ffmpeg twice:
 *             - HLS bundle (single 720p rendition is fine for portfolio
 *               scope; multi-rendition ABR can be layered on later
 *               without changing the API contract).
 *             - One PNG thumbnail at ~10% of the duration.
 *        d) Uploads every segment + the playlist to
 *           `videos-hls/{lessonId}/` and the thumbnail to
 *           `thumbnails/{lessonId}.jpg`.
 *        e) Updates lesson: hlsPath, thumbnailUrl, durationSeconds,
 *           status=READY.
 *        f) Removes the raw object (we have the HLS bundle now).
 *
 * Errors flip the lesson to FAILED and re-throw so BullMQ records the
 * failure. AGENTS.md forbids console.log for errors — Sentry catches
 * the rejection at the worker level.
 */
import type { Job } from 'bullmq'
import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

import {
  BUCKETS,
  downloadObjectStream,
  deleteObject,
  deletePrefix,
  putObject,
  s3,
} from '../lib/minio.js'
import { ListObjectsV2Command } from '@aws-sdk/client-s3'
import { prisma } from '../lib/prisma.js'

const log = (msg: string): void => console.info(`[video-processor] ${msg}`)

interface VideoJobData {
  lessonId: string
}

// ── Helpers ────────────────────────────────────────────────────────────

async function findRawObjectKey(lessonId: string): Promise<string | null> {
  // Raw uploads land at videos-raw/{lessonId}.{ext}. We don't know the
  // extension — list the prefix and pick the first match.
  const res = await s3().send(
    new ListObjectsV2Command({
      Bucket: BUCKETS.VIDEOS_RAW,
      Prefix: `${lessonId}.`,
      MaxKeys: 5,
    }),
  )
  return res.Contents?.[0]?.Key ?? null
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-2000)}`))
    })
  })
}

function runFfprobeDurationSec(path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      path,
    ])
    let out = ''
    let err = ''
    proc.stdout.on('data', (c: Buffer) => {
      out += c.toString('utf8')
    })
    proc.stderr.on('data', (c: Buffer) => {
      err += c.toString('utf8')
    })
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffprobe exited ${code}: ${err}`))
      const n = Number.parseFloat(out.trim())
      if (Number.isFinite(n)) resolve(n)
      else reject(new Error(`ffprobe returned non-numeric: "${out.trim()}"`))
    })
  })
}

function contentTypeForKey(key: string): string {
  if (key.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl'
  if (key.endsWith('.ts')) return 'video/mp2t'
  if (key.endsWith('.jpg') || key.endsWith('.jpeg')) return 'image/jpeg'
  if (key.endsWith('.png')) return 'image/png'
  return 'application/octet-stream'
}

// ── Processor ──────────────────────────────────────────────────────────

export async function processVideoJob(job: Job<VideoJobData>): Promise<void> {
  const { lessonId } = job.data
  if (!lessonId) throw new Error('processVideoJob: missing lessonId')

  log(`job ${job.id}: starting lesson=${lessonId}`)

  // Ensure the lesson row exists and is the expected type. If someone
  // deleted the lesson while the job was queued we just no-op.
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } })
  if (!lesson) {
    log(`job ${job.id}: lesson ${lessonId} gone, skipping`)
    return
  }
  if (lesson.type !== 'VIDEO') {
    throw new Error(`Lesson ${lessonId} is type ${lesson.type}, refusing`)
  }

  const work = join(tmpdir(), `lms-vp-${lessonId}-${job.id ?? Date.now()}`)
  await mkdir(work, { recursive: true })
  const inputPath = join(work, 'input')
  const hlsDir = join(work, 'hls')
  const thumbPath = join(work, 'thumb.jpg')
  await mkdir(hlsDir, { recursive: true })

  try {
    const rawKey = await findRawObjectKey(lessonId)
    if (!rawKey) {
      throw new Error(`No raw upload found for lesson ${lessonId}`)
    }
    log(`job ${job.id}: downloading ${rawKey}`)
    const stream = await downloadObjectStream(BUCKETS.VIDEOS_RAW, rawKey)
    await pipeline(stream, createWriteStream(inputPath))

    const stats = await stat(inputPath)
    log(`job ${job.id}: downloaded ${stats.size} bytes`)

    log(`job ${job.id}: probing duration`)
    const duration = await runFfprobeDurationSec(inputPath)
    log(`job ${job.id}: duration=${duration.toFixed(1)}s`)

    // ── HLS encode ──────────────────────────────────────────────────
    // Single 720p rendition. -hls_time 6 keeps segments small enough
    // for fast seeks. -hls_playlist_type vod produces a complete
    // playlist (no live-window).
    log(`job ${job.id}: encoding HLS`)
    await runFfmpeg([
      '-y',
      '-i',
      inputPath,
      '-vf',
      "scale='min(1280,iw)':'-2'",
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-profile:v',
      'main',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '2',
      '-hls_time',
      '6',
      '-hls_playlist_type',
      'vod',
      '-hls_segment_filename',
      join(hlsDir, 'seg-%04d.ts'),
      join(hlsDir, 'index.m3u8'),
    ])

    // ── Thumbnail (one frame at ~10% in) ────────────────────────────
    const thumbAt = Math.max(1, Math.floor(duration * 0.1))
    log(`job ${job.id}: extracting thumbnail at ${thumbAt}s`)
    await runFfmpeg([
      '-y',
      '-ss',
      String(thumbAt),
      '-i',
      inputPath,
      '-frames:v',
      '1',
      '-vf',
      "scale='min(1280,iw)':'-2'",
      '-q:v',
      '3',
      thumbPath,
    ])

    // ── Upload everything ───────────────────────────────────────────
    log(`job ${job.id}: uploading HLS bundle`)
    // Wipe any prior HLS bundle (re-upload case). The complete handler
    // already does this on enqueue, but a worker retry after partial
    // upload would otherwise leave orphan segments.
    await deletePrefix(BUCKETS.VIDEOS_HLS, `${lessonId}/`)

    const entries = await readdir(hlsDir)
    for (const name of entries) {
      const key = `${lessonId}/${name}`
      await putObject(
        BUCKETS.VIDEOS_HLS,
        key,
        createReadStream(join(hlsDir, name)),
        contentTypeForKey(name),
      )
    }

    const thumbKey = `${lessonId}.jpg`
    await putObject(
      BUCKETS.THUMBNAILS,
      thumbKey,
      createReadStream(thumbPath),
      'image/jpeg',
    )

    // ── Persist + cleanup ───────────────────────────────────────────
    await prisma.lesson.update({
      where: { id: lessonId },
      data: {
        status: 'READY',
        hlsPath: `${lessonId}/`,
        thumbnailUrl: thumbKey,
        durationSeconds: Math.round(duration),
      },
    })

    // The raw upload is no longer needed.
    await deleteObject(BUCKETS.VIDEOS_RAW, rawKey)

    log(`job ${job.id}: done`)
  } catch (err) {
    await prisma.lesson
      .update({ where: { id: lessonId }, data: { status: 'ERROR' } })
      .catch(() => {
        /* ignore — DB might be down too */
      })
    throw err
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined)
  }
}
