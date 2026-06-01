/**
 * Soketi channel names and event payload contracts.
 * Source of truth: LMS_Backend_Schema.md §6.
 *
 * All private/presence channels require auth via POST /api/soketi/auth.
 */

export type ChannelName =
  /** Live class room. */
  | `presence-class.${string}`
  /** Live class chat. */
  | `private-class-chat.${string}`
  /** Per-user in-app notifications. */
  | `private-user.${string}`

// ─── Live Class events ───────────────────────────────────────

export type BroadcastStartEvent = {
  instructorId: string
  /** Unix ms. */
  startedAt: number
}

export type BroadcastChunkEvent = {
  /** base64-encoded ArrayBuffer. */
  chunk: string
  /** Monotonically increasing. */
  sequence: number
  /** Unix ms. */
  timestamp: number
}

export type BroadcastEndEvent = {
  liveClassId: string
  /** Unix ms. */
  endedAt: number
}

export type AttendeeJoinEvent = {
  userId: string
  name: string
}

export type AttendeeLeaveEvent = {
  userId: string
}

export type ChatMessageEvent = {
  /** nanoid */
  id: string
  userId: string
  username: string
  text: string
  /** Unix ms. */
  timestamp: number
}

// ─── Notifications ───────────────────────────────────────────

export type InAppNotificationEvent = {
  id: string
  type: string
  title: string
  body: string
  link?: string
  /** ISO 8601 */
  createdAt: string
}

// ─── Event name constants ────────────────────────────────────

export const SOKETI_EVENTS = {
  // Live class — server-emitted on presence channel
  BROADCAST_START: 'broadcast-start',
  BROADCAST_CHUNK: 'broadcast-chunk',
  BROADCAST_END: 'broadcast-end',
  // Client-events on presence channel (must be prefixed `client-` per Pusher)
  ATTENDEE_JOIN: 'client-attendee-join',
  ATTENDEE_LEAVE: 'client-attendee-leave',
  // Chat
  CHAT_MESSAGE: 'client-chat-message',
  // Notifications (server-emitted)
  NOTIFICATION: 'notification',
} as const
