# LMS — Agent Context

This file is read automatically by your AI coding agent. It defines the full project context, rules, and conventions. Never contradict anything in this file.

---

## What This Project Is

A global online learning marketplace (Udemy-style). Instructors create and sell courses. Students buy and learn. Platform takes a 30% revenue cut. Money flows through the platform first, then instructors get paid out. Portfolio project — no real users, but built to production standards.

---

## Stack — Non-Negotiable

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, App Router, TypeScript, Tailwind CSS |
| Backend | Hono 4, TypeScript, Node.js 20 |
| ORM | Prisma 5 |
| Database | PostgreSQL 16 |
| Cache | Valkey (Redis-compatible) via ioredis |
| Files | MinIO via @aws-sdk/client-s3 |
| Auth | Authentik (OIDC/JWT — no next-auth, no passport) |
| Realtime | Soketi (Pusher-compatible) via pusher + pusher-js |
| Workflows | Temporal via @temporalio/* |
| Queues | BullMQ 5 |
| Search | Typesense via typesense package |
| Payments | Stripe |
| Notifications | Novu |
| Analytics | PostHog |
| Feature flags | Unleash |
| Error tracking | GlitchTip (Sentry-compatible DSN — use @sentry/node + @sentry/nextjs) |
| Monorepo | Turborepo + pnpm workspaces |

**Never suggest replacing any of these with an alternative.** Do not suggest Prisma → Drizzle, Soketi → Pusher cloud, Valkey → Upstash, etc. The services are self-hosted and already running.

---

## Monorepo Layout

```
lms/
├── apps/
│   ├── frontend/          # Next.js 15 — port 3000
│   └── backend/           # Hono — port 3001
├── packages/
│   ├── db/                # Prisma schema + client (@lms/db)
│   ├── types/             # Shared TS types (@lms/types)
│   └── config/            # Shared eslint/tsconfig (@lms/config)
├── infra/
│   ├── docker-compose.yml
│   └── caddy/Caddyfile
├── AGENTS.md              # This file
├── turbo.json
└── pnpm-workspace.yaml
```

Import shared packages as:
```typescript
import { prisma } from '@lms/db'
import type { CourseListItem } from '@lms/types'
```

---

## Service Connection Strings

**Always use Docker service names — never `localhost` inside containers.**

```
DATABASE_URL      = postgresql://lms:{password}@postgres:5432/lms
REDIS_URL         = redis://redis:6379
MINIO_ENDPOINT    = minio        (port 9000, not localhost)
AUTHENTIK_URL     = http://authentik-server:9000
AUTHENTIK_JWKS    = http://authentik-server:9000/application/o/{slug}/jwks/
SOKETI_HOST       = soketi       (port 6001)
TEMPORAL_HOST     = temporal:7233
TYPESENSE_HOST    = typesense    (port 8108)
NOVU_API_URL      = http://novu-api:3000
LAGO_API_URL      = http://lago-api:3000
POSTHOG_HOST      = http://posthog:8000
UNLEASH_URL       = http://unleash:4242
IMGPROXY_URL      = http://imgproxy:8080
```

For local dev (running outside Docker), replace service names with `localhost`.

---

## Auth Rules

- Auth is handled entirely by **Authentik**. Do not install or use next-auth, passport, lucia, or any other auth library.
- The Hono backend validates JWTs using Authentik's JWKS endpoint via the `jose` package.
- JWT is passed as `Authorization: Bearer {token}` on every API request.
- The JWKS URL format is: `http://authentik-server:9000/application/o/{AUTHENTIK_APP_SLUG}/jwks/`
- User roles come from the JWT `groups` claim as a string array: `["instructors"]` or `["admins"]`.
- The `requireRole` middleware checks `user.groups.includes(role)`.
- On the frontend, the token is stored in an `httpOnly` cookie named `lms-token`, set by the `/auth/callback` route after the Authentik OIDC flow completes.
- Next.js middleware checks for `lms-token` to protect routes — it does NOT call the backend on every request.

---

## File Upload & Storage Rules

- All files (videos, PDFs, thumbnails, recordings) go to **MinIO** only.
- Never use the local filesystem for persistent file storage.
- Never expose MinIO bucket URLs directly to the frontend.
- Video URLs must be **presigned** (generated on each request, 1-hour expiry, never cached).
- Thumbnail images must always go through **Imgproxy** — never served directly from MinIO.
- Imgproxy URL format: `{IMGPROXY_URL}/{signature}/resize:fill:{w}:{h}/plain/s3://{bucket}/{key}`
- Video files are stored as HLS in MinIO bucket `videos-hls/{lessonId}/` after processing.

---

## Background Job Rules

- All async work goes through **BullMQ queues** — never `setTimeout`, never `setInterval` for business logic.
- Queue names: `video-processing`, `search-index`, `notifications`, `post-class`, `review-rating`, `reconcile`
- Workers run in a **separate process** (`apps/backend/src/worker.ts`) — not inside the Hono server.
- Do not add heavy async logic directly inside Hono route handlers. Push a job and return fast.
- The enrollment flow (payment → access → email) is a **Temporal workflow**, not a BullMQ job. Use Temporal for anything that must never partially complete.

---

## Database Rules

- All database access goes through **Prisma** — no raw SQL except for index creation in migrations.
- The Prisma client is instantiated once and exported from `apps/backend/src/lib/prisma.ts`.
- Never instantiate `new PrismaClient()` outside of that file.
- Use `prisma.$transaction([...])` for any operation that writes to multiple tables atomically.
- The `averageRating` column on `Course` is a denormalized cache — it is updated by a BullMQ job after each review, not calculated on read.
- The `enrollmentCount` column on `Course` is a denormalized cache — incremented in the Temporal enrollment activity.

---

## API Rules

- All API routes are in `apps/backend/src/routes/`.
- All routes use Hono's router — not Express, not Fastify.
- All protected routes go through `authMiddleware` which validates the JWT.
- Request body validation uses **Zod** schemas only — no manual validation.
- All error responses use this shape: `{ error: string, code?: string, status: number }`
- The `/api/webhooks/stripe` route is public (no auth) — it validates the Stripe signature internally.
- The `/metrics` route is public — it exposes Prometheus metrics.

---

## Frontend Rules

- Use **App Router** only — no Pages Router, no `getServerSideProps`.
- Server components by default. Add `'use client'` only when you need browser APIs or React hooks.
- All API calls from client components go through **SWR** (`useSWR`, `useSWRMutation`).
- Server components fetch directly using `fetch` with Next.js cache options.
- Global state (UI only — modals, drawers, etc.) uses **Zustand**.
- Never use `localStorage` or `sessionStorage`.
- Never store tokens in JavaScript-accessible storage — the token is in an `httpOnly` cookie only.
- Tailwind only for styling — no inline styles, no CSS modules, no styled-components.
- All images go through Next.js `<Image />` component — never raw `<img>` tags.

---

## TypeScript Rules

- Strict mode is on everywhere (`"strict": true` in all tsconfigs).
- Never use `any`. Use `unknown` and narrow it, or define a proper type.
- All shared types live in `packages/types/src/`. Import from `@lms/types`.
- API request/response shapes are defined in `packages/types/src/api.ts`.
- BullMQ job payloads are defined in `packages/types/src/events.ts`.
- Soketi event types are defined in `packages/types/src/soketi.ts`.

---

## Soketi / WebSocket Rules

- Soketi is Pusher-compatible. Use the `pusher` package on the backend and `pusher-js` on the frontend.
- All private and presence channels require auth via `POST /api/soketi/auth`.
- Channel naming convention:
  - `presence-class.{classId}` — live class room
  - `private-class-chat.{classId}` — live class chat
  - `private-user.{userId}` — per-user in-app notifications

---

## Search Rules

- All search queries go through **Typesense** — never `ILIKE` queries on Postgres for user-facing search.
- The Typesense `courses` collection is the search index. Postgres is the source of truth.
- The index is updated via a `search-index` BullMQ job triggered whenever a course is published, updated, or deleted.
- A reconciliation cron job runs every 30 minutes to catch any missed updates.

---

## Testing Rules

- Unit tests: **Vitest** in `apps/backend/src/**/*.test.ts`
- Component tests: **Vitest + React Testing Library** in `apps/frontend/**/*.test.tsx`
- E2E tests: **Playwright** in `apps/frontend/tests/e2e/`
- Mock Prisma and external service clients in unit tests — never hit real databases in unit tests.
- Always write a test for payment flow, auth middleware, and quiz score calculation.

---

## What NOT To Do

- Do not use `localhost` in any connection string inside a Docker container.
- Do not cache presigned MinIO URLs — regenerate on every request.
- Do not add business logic inside Temporal workflows — only in activities.
- Do not call Novu's API directly from route handlers — push a `notifications` BullMQ job.
- Do not use `console.log` for errors — use Sentry/GlitchTip: `Sentry.captureException(err)`.
- Do not create new Prisma migrations manually — use `pnpm db:migrate:dev`.
- Do not add secrets to `.env` files that are committed to git. Use `.env.local` for local dev.
- Do not use the Lago API directly for the portfolio build — read earnings from the `transactions` table in Postgres.
- Do not suggest Infisical runtime secret injection for the portfolio build — secrets come from `.env`.