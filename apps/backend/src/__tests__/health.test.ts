/**
 * Smoke tests for the unauthenticated endpoints — `/health` should return 200
 * without any auth header.
 */
import { describe, expect, it } from 'vitest'
import health from '../routes/health.js'

describe('GET /health', () => {
  it('returns 200 ok status', async () => {
    const res = await health.request('/')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { status: string; service: string }
    expect(body.status).toBe('ok')
    expect(body.service).toBe('@lms/backend')
  })
})
