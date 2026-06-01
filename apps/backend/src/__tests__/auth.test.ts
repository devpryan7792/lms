/**
 * Unit test for the auth middleware: rejects missing/malformed Authorization
 * headers without ever touching JWKS.
 */
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { authMiddleware } from '../middleware/auth.js'

function makeApp(): Hono {
  const app = new Hono()
  app.use('*', authMiddleware)
  app.get('/protected', (c) => c.json({ ok: true }))
  return app
}

describe('authMiddleware', () => {
  it('rejects requests with no Authorization header', async () => {
    const res = await makeApp().request('/protected')
    expect(res.status).toBe(401)
  })

  it('rejects non-Bearer Authorization', async () => {
    const res = await makeApp().request('/protected', {
      headers: { Authorization: 'Basic abc' },
    })
    expect(res.status).toBe(401)
  })

  it('rejects an obviously invalid Bearer token', async () => {
    const res = await makeApp().request('/protected', {
      headers: { Authorization: 'Bearer not-a-real-jwt' },
    })
    expect(res.status).toBe(401)
  })
})
