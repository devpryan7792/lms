/**
 * Frontend env access.
 *
 * Public vars (NEXT_PUBLIC_*) are inlined by Next at build time.
 * Server-only vars are read on demand inside server components / route
 * handlers — never imported into client components.
 *
 * Source of truth for var names: /.env.example
 */

/**
 * Server-side env. Throws if accessed in the browser to guarantee secrets
 * never leak into the JS bundle.
 */
export function serverEnv() {
  if (typeof window !== 'undefined') {
    throw new Error('serverEnv() must not be called from a client component');
  }
  return {
    AUTHENTIK_URL: process.env.AUTHENTIK_URL ?? 'http://localhost:9300',
    AUTHENTIK_APP_SLUG: process.env.AUTHENTIK_APP_SLUG ?? 'lms',
    AUTHENTIK_CLIENT_ID: process.env.AUTHENTIK_CLIENT_ID ?? '',
    AUTHENTIK_CLIENT_SECRET: process.env.AUTHENTIK_CLIENT_SECRET ?? '',
    AUTHENTIK_ISSUER:
      process.env.AUTHENTIK_ISSUER ?? 'http://localhost:9300/application/o/lms/',
    BACKEND_URL: process.env.BACKEND_URL ?? 'http://localhost:3001',
    FRONTEND_URL: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    NODE_ENV: process.env.NODE_ENV ?? 'development',
  } as const;
}

/**
 * Public env — safe in both server and client components.
 *
 * NB: `process.env.NEXT_PUBLIC_*` is statically replaced at build time so
 * the destructuring below produces correct values in the browser too.
 */
export const publicEnv = {
  API_URL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001',
  SOKETI_HOST: process.env.NEXT_PUBLIC_SOKETI_HOST ?? 'localhost',
  SOKETI_PORT: process.env.NEXT_PUBLIC_SOKETI_PORT ?? '6001',
  SOKETI_APP_KEY: process.env.NEXT_PUBLIC_SOKETI_APP_KEY ?? 'lms-key',
  STRIPE_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
  POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY ?? '',
  IMGPROXY_URL:
    process.env.NEXT_PUBLIC_IMGPROXY_URL ?? 'http://localhost:8080',
} as const;
