/**
 * Augment Hono's `ContextVariableMap` so `c.get('user')` is fully typed across
 * every route handler.
 *
 * Source of truth: LMS_Backend_Schema.md §9.
 */
import 'hono'

export type AuthUser = {
  id: string
  email: string
  groups: string[]
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser
    requestId: string
  }
}
