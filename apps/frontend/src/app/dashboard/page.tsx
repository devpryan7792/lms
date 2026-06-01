import Link from 'next/link';
import { apiServer, ApiError } from '@/lib/api';
import { Button } from '@/components/Button';

interface MeResponse {
  id: string;
  email: string;
  name: string;
  groups?: string[];
}

interface EnrollmentsResponse {
  items: Array<{
    id: string;
    enrolledAt: string;
    progressPercent: number;
    completedAt: string | null;
    course: {
      id: string;
      slug: string;
      title: string;
      thumbnailUrl: string | null;
      level: string;
      language: string;
    };
  }>;
}

/**
 * Student dashboard. Calls /api/auth/me (canonical profile) +
 * /api/enrollments/mine (continue-learning list).
 *
 * Cookie gating is done by src/middleware.ts; if either call 401s we
 * still render with the error so the user knows what's wrong.
 */
export default async function DashboardPage() {
  const [meResult, enrollmentsResult] = await Promise.allSettled([
    apiServer<MeResponse>('/api/auth/me'),
    apiServer<EnrollmentsResponse>('/api/enrollments/mine'),
  ]);

  const me =
    meResult.status === 'fulfilled'
      ? meResult.value
      : meResult.reason instanceof ApiError
        ? { error: `${meResult.reason.status} ${meResult.reason.message}` }
        : { error: (meResult.reason as Error).message };

  const enrollments =
    enrollmentsResult.status === 'fulfilled' ? enrollmentsResult.value.items : [];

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

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Continue learning</h2>
        {enrollments.length === 0 ? (
          <p className="mt-2 text-sm text-text-muted">
            You haven&apos;t enrolled in any courses yet.{' '}
            <Link href="/browse" className="text-accent hover:underline">
              Browse courses
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {enrollments.map((e) => (
              <li
                key={e.id}
                className="card flex flex-col gap-3 transition hover:border-accent/40"
              >
                <Link
                  href={`/learn/${e.course.slug}`}
                  className="flex flex-col gap-3"
                >
                  <div className="aspect-video w-full rounded-md bg-bg-base" />
                  <div className="flex flex-col gap-1">
                    <h3 className="text-base font-medium">{e.course.title}</h3>
                    <p className="text-xs text-text-muted">
                      {e.course.level} · {e.course.language}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded bg-bg-base">
                      <div
                        className="h-full bg-accent"
                        style={{ width: `${e.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-text-muted">
                      {Math.round(e.progressPercent)}%
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-medium uppercase tracking-wide text-text-secondary">
          Your profile
        </h2>
        <pre className="mt-3 overflow-auto rounded-md bg-bg-base p-4 font-mono text-xs leading-relaxed text-text-secondary">
          {JSON.stringify(me, null, 2)}
        </pre>
      </section>
    </div>
  );
}
