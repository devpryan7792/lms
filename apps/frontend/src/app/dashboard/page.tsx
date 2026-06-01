import { apiServer, ApiError } from '@/lib/api';
import Link from 'next/link';
import { Button } from '@/components/Button';

interface MeResponse {
  id: string;
  email: string;
  name: string;
  groups?: string[];
}

/**
 * Authenticated dashboard root. Calls GET /api/auth/me on the backend so
 * the user record is upserted (per PR 2 contract) and we get the canonical
 * profile. The /api/auth route validates the JWT in the cookie.
 *
 * Routes inside /dashboard/* are gated by src/middleware.ts (cookie
 * presence). Full role-based gating arrives in PR 13/14.
 */
export default async function DashboardPage() {
  let me: MeResponse | { error: string };
  try {
    me = await apiServer<MeResponse>('/api/auth/me');
  } catch (err) {
    me =
      err instanceof ApiError
        ? { error: `${err.status} ${err.message}` }
        : { error: (err as Error).message };
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
        <Link href="/auth/logout">
          <Button variant="secondary" size="sm">
            Log out
          </Button>
        </Link>
      </div>

      <div className="card mt-8">
        <h2 className="text-sm font-medium uppercase tracking-wide text-text-secondary">
          Your profile
        </h2>
        <pre className="mt-3 overflow-auto rounded-md bg-bg-base p-4 font-mono text-xs leading-relaxed text-text-secondary">
          {JSON.stringify(me, null, 2)}
        </pre>
      </div>

      <p className="mt-6 text-sm text-text-muted">
        Enrolled courses, in-progress lessons, and live class schedule will
        appear here once PR 4/6/10 land.
      </p>
    </div>
  );
}
