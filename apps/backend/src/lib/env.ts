/**
 * Typed environment loader.
 *
 * All access to `process.env` should go through this module — never read
 * `process.env.X` directly elsewhere. Schema-validated on first import; clear
 * error if a required var is missing.
 */
import { z } from 'zod'

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),

  // Frontend origin (for CORS).
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),

  // Database
  DATABASE_URL: z.string().min(1),

  // Redis / Valkey
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  // MinIO / S3
  MINIO_ENDPOINT: z.string().min(1).default('localhost'),
  MINIO_PORT: z.coerce.number().int().positive().default(9000),
  MINIO_ACCESS_KEY: z.string().min(1).default('minioadmin'),
  MINIO_SECRET_KEY: z.string().min(1).default('changeme'),
  MINIO_USE_SSL: z
    .string()
    .transform((v) => v === 'true' || v === '1')
    .default('false'),

  // Authentik
  AUTHENTIK_URL: z.string().url().default('http://localhost:9300'),
  AUTHENTIK_APP_SLUG: z.string().min(1).default('lms'),
  AUTHENTIK_CLIENT_ID: z.string().optional(),
  AUTHENTIK_CLIENT_SECRET: z.string().optional(),
  AUTHENTIK_ISSUER: z.string().url().optional(),

  // Soketi
  SOKETI_HOST: z.string().min(1).default('localhost'),
  SOKETI_PORT: z.coerce.number().int().positive().default(6001),
  SOKETI_APP_ID: z.string().min(1).default('lms'),
  SOKETI_APP_KEY: z.string().min(1).default('lms-key'),
  SOKETI_APP_SECRET: z.string().min(1).default('changeme_soketi_secret'),

  // Temporal
  TEMPORAL_HOST: z.string().min(1).default('localhost:7233'),

  // Typesense
  TYPESENSE_HOST: z.string().min(1).default('localhost'),
  TYPESENSE_PORT: z.coerce.number().int().positive().default(8108),
  TYPESENSE_API_KEY: z.string().min(1).default('changeme_typesense_key'),

  // Stripe
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Novu
  NOVU_API_URL: z.string().url().default('http://localhost:3100'),
  NOVU_API_KEY: z.string().optional(),

  // PostHog
  POSTHOG_HOST: z.string().url().default('http://localhost:8000'),
  POSTHOG_KEY: z.string().optional(),

  // Sentry / GlitchTip
  SENTRY_DSN: z.string().optional(),

  // Imgproxy
  IMGPROXY_URL: z.string().url().default('http://localhost:8080'),
  IMGPROXY_KEY: z.string().optional(),
  IMGPROXY_SALT: z.string().optional(),

  // Platform config
  PLATFORM_CUT_PERCENT: z.coerce.number().min(0).max(100).default(30),
})

export type Env = z.infer<typeof EnvSchema>

let cached: Env | undefined

export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env)
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
        .join('\n')
      throw new Error(
        `Invalid environment configuration:\n${issues}\n\n` +
          `See .env.example for required variables.`,
      )
    }
    cached = parsed.data
  }
  return cached
}

/**
 * Authentik JWKS URL derived from base URL + app slug.
 * Format per AGENTS.md: `{AUTHENTIK_URL}/application/o/{slug}/jwks/`.
 */
export function authentikJwksUrl(): string {
  const { AUTHENTIK_URL, AUTHENTIK_APP_SLUG } = env()
  return `${AUTHENTIK_URL.replace(/\/$/, '')}/application/o/${AUTHENTIK_APP_SLUG}/jwks/`
}

export function authentikIssuer(): string {
  const { AUTHENTIK_URL, AUTHENTIK_APP_SLUG, AUTHENTIK_ISSUER } = env()
  return (
    AUTHENTIK_ISSUER ??
    `${AUTHENTIK_URL.replace(/\/$/, '')}/application/o/${AUTHENTIK_APP_SLUG}/`
  )
}
