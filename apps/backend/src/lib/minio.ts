/**
 * MinIO / S3 client.
 *
 * Per AGENTS.md "File Upload & Storage Rules":
 *   - All files (videos, PDFs, thumbnails, recordings) go to MinIO only.
 *   - Never expose bucket URLs directly to the frontend.
 *   - Video URLs MUST be presigned per-request — never cached.
 *
 * Bucket layout per LMS_Backend_Schema.md §3.
 */
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Readable } from 'node:stream'
import { env } from './env.js'

export const BUCKETS = {
  VIDEOS_RAW: 'videos-raw',
  VIDEOS_HLS: 'videos-hls',
  THUMBNAILS: 'thumbnails',
  PDFS: 'pdfs',
  RECORDINGS: 'recordings',
  CHUNKS: 'chunks',
} as const

export type BucketName = (typeof BUCKETS)[keyof typeof BUCKETS]

let cached: S3Client | undefined

export function s3(): S3Client {
  if (!cached) {
    const { MINIO_ENDPOINT, MINIO_PORT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, MINIO_USE_SSL } =
      env()
    cached = new S3Client({
      endpoint: `${MINIO_USE_SSL ? 'https' : 'http'}://${MINIO_ENDPOINT}:${MINIO_PORT}`,
      region: 'us-east-1',
      credentials: {
        accessKeyId: MINIO_ACCESS_KEY,
        secretAccessKey: MINIO_SECRET_KEY,
      },
      forcePathStyle: true,
    })
  }
  return cached
}

/**
 * Generate a 1-hour presigned GET URL.
 *
 * AGENTS.md rule: never cache the returned URL — regenerate on every request.
 */
export async function presignedGetUrl(
  bucket: BucketName,
  key: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const cmd = new GetObjectCommand({ Bucket: bucket, Key: key })
  return getSignedUrl(s3(), cmd, { expiresIn: expiresInSeconds })
}

/**
 * Generate a presigned PUT URL for direct browser uploads (raw videos, etc).
 */
export async function presignedPutUrl(
  bucket: BucketName,
  key: string,
  contentType: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const cmd = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType })
  return getSignedUrl(s3(), cmd, { expiresIn: expiresInSeconds })
}

/**
 * Stream-download an object as a Node Readable.
 * Used by the video-processing worker to feed ffmpeg without buffering
 * the whole video into memory.
 */
export async function downloadObjectStream(
  bucket: BucketName,
  key: string,
): Promise<Readable> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!res.Body) {
    throw new Error(`MinIO object missing body: ${bucket}/${key}`)
  }
  return res.Body as Readable
}

/**
 * Server-side PUT. Used for files we produce on the backend (HLS
 * segments, thumbnails). Clients use presignedPutUrl instead and PUT
 * directly to MinIO.
 */
export async function putObject(
  bucket: BucketName,
  key: string,
  body: Buffer | Uint8Array | string | Readable,
  contentType: string,
): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  )
}

/**
 * Delete a single object. Idempotent.
 */
export async function deleteObject(bucket: BucketName, key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
}

/**
 * Delete every object under a given prefix. Used to clean up a lesson's
 * HLS bundle on re-upload or delete.
 */
export async function deletePrefix(bucket: BucketName, prefix: string): Promise<void> {
  let continuationToken: string | undefined
  do {
    const list = await s3().send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    )
    const keys = list.Contents?.map((o) => o.Key).filter((k): k is string => Boolean(k)) ?? []
    if (keys.length > 0) {
      await s3().send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })) },
        }),
      )
    }
    continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined
  } while (continuationToken)
}
