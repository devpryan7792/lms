import Link from 'next/link';
import { Button } from '@/components/Button';

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-20">
      <section className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:items-center">
        <div className="flex flex-col gap-6">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-border-subtle bg-bg-subtle px-3 py-1 text-xs text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Self-hosted · Open infrastructure
          </span>
          <h1 className="text-balance text-5xl font-semibold tracking-tight sm:text-6xl">
            Live, interactive courses from{' '}
            <span className="text-accent">world-class instructors</span>.
          </h1>
          <p className="max-w-xl text-pretty text-lg text-text-secondary">
            A global online learning marketplace. Buy a course once, learn for
            life. Built on a stack you actually own.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/browse">
              <Button size="lg">Browse courses</Button>
            </Link>
            <Link href="/instructor">
              <Button size="lg" variant="secondary">
                Become an instructor
              </Button>
            </Link>
          </div>
        </div>

        <div className="card flex flex-col gap-4">
          <h2 className="text-sm font-medium uppercase tracking-wide text-text-secondary">
            Build order
          </h2>
          <ol className="grid grid-cols-1 gap-2 text-sm text-text-secondary sm:grid-cols-2">
            {BUILD_ORDER.map((item, i) => (
              <li key={item} className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-text-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

const BUILD_ORDER = [
  'Monorepo scaffold',
  'Backend skeleton',
  'Frontend skeleton',
  'Course CRUD',
  'Video uploads + HLS',
  'Course player',
  'Search (Typesense)',
  'Payments + Temporal',
  'Quizzes',
  'Live classes (Soketi)',
  'Notifications (Novu)',
  'Reviews',
  'Instructor dashboard',
  'Admin panel',
  'Observability',
  'CI',
];
