import Link from 'next/link';
import { redirect } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { Button } from '@/components/Button';

interface MyCoursesResponse {
  data: Array<{
    id: string;
    title: string;
    slug: string;
    status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
    level: string;
    language: string;
    priceCents: number;
    isFree: boolean;
    enrollmentCount: number;
    averageRating: number;
    createdAt: string;
  }>;
}

/**
 * /instructor — instructor course list.
 *
 * Server component. Reads the auth cookie, calls /api/courses/mine/list,
 * which the backend rejects with 403 if the user isn't in the
 * 'instructors' group. We just redirect to /dashboard in that case.
 */
export default async function InstructorPage() {
  let data: MyCoursesResponse;
  try {
    data = await apiServer<MyCoursesResponse>('/api/courses/mine/list');
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      redirect('/dashboard');
    }
    throw err;
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Your courses</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {data.data.length === 0
              ? 'No courses yet. Create your first one to get started.'
              : `${data.data.length} course${data.data.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <Link href="/instructor/courses/new">
          <Button>+ New course</Button>
        </Link>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-4">
        {data.data.length === 0 ? (
          <EmptyState />
        ) : (
          data.data.map((c) => (
            <Link
              key={c.id}
              href={`/instructor/courses/${c.id}/edit`}
              className="card flex flex-col gap-3 transition-colors duration-crisp ease-crisp hover:bg-bg-muted sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold">{c.title}</h2>
                  <StatusBadge status={c.status} />
                </div>
                <p className="text-xs text-text-muted">
                  {c.level} · {c.language} · {c.enrollmentCount} enrolled · ★{' '}
                  {c.averageRating.toFixed(1)}
                </p>
              </div>
              <div className="text-sm text-text-secondary">
                {c.isFree ? 'Free' : `$${(c.priceCents / 100).toFixed(2)}`}
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PUBLISHED: 'bg-success-bg text-success-text',
    DRAFT: 'bg-bg-emphasis text-text-secondary',
    ARCHIVED: 'bg-danger-bg text-danger-text',
  };
  return (
    <span
      className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${styles[status] ?? styles.DRAFT}`}
    >
      {status}
    </span>
  );
}

function EmptyState() {
  return (
    <div className="card flex flex-col items-start gap-3">
      <p className="text-sm text-text-secondary">
        You have no courses yet.
      </p>
      <Link href="/instructor/courses/new">
        <Button size="sm">Create your first course</Button>
      </Link>
    </div>
  );
}
