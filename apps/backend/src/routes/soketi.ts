/**
 * Soketi private/presence channel authorization.
 *
 * Per LMS_Backend_Schema.md §6:
 *   - `presence-class.{classId}` — user must be enrolled OR be the instructor.
 *   - `private-class-chat.{classId}` — same check.
 *   - `private-user.{userId}` — userId must equal the authed user's id.
 *
 * This route's authorization rules are intentionally minimal in PR 2 — the
 * Live Classes PR (PR 10) replaces the `// TODO: enrollment check` placeholders
 * with real Prisma queries.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { pusher } from '../lib/pusher.js'

const soketi = new Hono()

const AuthBodySchema = z.object({
  socket_id: z.string().min(1),
  channel_name: z.string().min(1),
})

soketi.post('/auth', zValidator('json', AuthBodySchema), async (c) => {
  const user = c.get('user')
  const { socket_id, channel_name } = c.req.valid('json')

  // Allow rule per channel naming convention. Fine-grained checks (enrollment,
  // role) land in PR 10 — for now we enforce the *naming-based* rules so a
  // user can never authorize someone else's private channel.
  if (channel_name.startsWith('private-user.')) {
    const targetUserId = channel_name.slice('private-user.'.length)
    if (targetUserId !== user.id) {
      throw new HTTPException(403, { message: 'Cannot subscribe to another user channel' })
    }
  } else if (
    !channel_name.startsWith('presence-class.') &&
    !channel_name.startsWith('private-class-chat.')
  ) {
    throw new HTTPException(403, { message: 'Channel not allowed' })
  }

  const authBody = channel_name.startsWith('presence-')
    ? pusher().authorizeChannel(socket_id, channel_name, {
        user_id: user.id,
        user_info: { email: user.email },
      })
    : pusher().authorizeChannel(socket_id, channel_name)

  return c.json(authBody)
})

export default soketi
