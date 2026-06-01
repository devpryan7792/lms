/**
 * /browse — Typesense-backed catalog.
 *
 * Server component: reads ?q, ?category, ?level, ?isFree, ?sort, ?page from
 * the URL and proxies them to /api/search. The search route is public, so
 * no auth required.
 *
 * Filters/sort changes update the URL via <SearchControls /> (client
 * component) — keeps shareable links + browser-history navigation working.
 */
import Link from 'next/link';
import { apiServer, ApiError } from '@/lib/api';
import { SearchControls } from './SearchControls';

interface SearchResponse {
  items: Array<{
    id: string;
    slug: string;
    title: string;
    description: string;
    thumbnailUrl: string | null;
    instructorName: string;
    category: string | null;
    level: string;
    language: string;
    priceCents: number;
    isFree: boolean;
    averageRating: number;
    enrollmentCount: number;
  }>;
  total: number;
  page: number;
  perPage: number;
  facets: Array<{
    field: string;
    counts: Array<{ value: string; count: number }>;
  }>;
}

type SP = Record<string, string | string[] | undefined>;

function pick(sp: SP, k: string): string | undefined {
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
}

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const q = pick(sp, 'q') ?? '';
  const category = pick(sp, 'category');
  const level = pick(sp, 'level');
  const isFree = pick(sp, 'isFree');
  const sort = pick(sp, 'sort') ?? 'relevance';
  const page = Number(pick(sp, 'page') ?? '1');

  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  if (category) qs.set('category', category);
  if (level) qs.set('level', level);
  if (isFree) qs.set('isFree', isFree);
  if (sort) qs.set('sort', sort);
  if (page > 1) qs.set('page', String(page));

  let data: SearchResponse | null = null;
  let error: string | null = null;
  try {
    data = await apiServer<SearchResponse>(`/api/search?${qs.toString()}`);
  } catch (e) {
    error =
      e instanceof ApiError ? `${e.status} ${e.message}` : (e as Error).message;
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-12">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Browse courses</h1>
        <p className="text-sm text-text-muted">
          {data
            ? `${data.total.toLocaleString()} ${data.total === 1 ? 'course' : 'courses'}${
                q ? ` for "${q}"` : ''
              }`
            : 'Loading…'}
        </p>
      </header>

      <SearchControls
        initialQ={q}
        initialSort={sort}
        initialCategory={category ?? ''}
        initialLevel={level ?? ''}
        initialIsFree={isFree === 'true'}
        facets={data?.facets ?? []}
      />

      {error ? (
        <div className="mt-8 rounded-md border border-danger-border bg-danger-bg p-4 text-sm text-danger-text">
          {error}
        </div>
      ) : null}

      {data && data.items.length === 0 ? (
        <p className="mt-12 text-center text-sm text-text-muted">
          No courses matched. Try a broader query.
        </p>
      ) : null}

      <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.items ?? []).map((c) => (
          <li
            key={c.id}
            className="card flex flex-col gap-3 transition hover:border-accent/40"
          >
            <Link href={`/courses/${c.slug}`} className="flex flex-col gap-3">
              <div className="aspect-video w-full overflow-hidden rounded-md bg-bg-base" />
              <div className="flex flex-col gap-1">
                <h2 className="text-base font-medium leading-tight">
                  {c.title}
                </h2>
                <p className="text-xs text-text-muted">
                  {c.instructorName} · {c.level} · {c.language}
                </p>
                <p className="line-clamp-2 text-xs text-text-secondary">
                  {c.description}
                </p>
              </div>
              <div className="mt-auto flex items-center justify-between text-xs text-text-muted">
                <span>★ {c.averageRating.toFixed(1)}</span>
                <span>
                  {c.isFree
                    ? 'Free'
                    : `$${(c.priceCents / 100).toFixed(2)}`}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {data && data.total > data.perPage ? (
        <Pagination
          page={data.page}
          perPage={data.perPage}
          total={data.total}
          base={qs}
        />
      ) : null}
    </div>
  );
}

function Pagination({
  page,
  perPage,
  total,
  base,
}: {
  page: number;
  perPage: number;
  total: number;
  base: URLSearchParams;
}) {
  const totalPages = Math.ceil(total / perPage);
  if (totalPages <= 1) return null;

  const mk = (p: number): string => {
    const u = new URLSearchParams(base);
    if (p === 1) u.delete('page');
    else u.set('page', String(p));
    return `/browse?${u.toString()}`;
  };

  return (
    <nav className="mt-10 flex items-center justify-center gap-1 text-sm">
      {page > 1 ? (
        <Link
          href={mk(page - 1)}
          className="rounded-xs px-2 py-1 text-text-secondary hover:bg-bg-muted"
        >
          ← Prev
        </Link>
      ) : null}
      <span className="font-mono text-xs text-text-muted">
        page {page} / {totalPages}
      </span>
      {page < totalPages ? (
        <Link
          href={mk(page + 1)}
          className="rounded-xs px-2 py-1 text-text-secondary hover:bg-bg-muted"
        >
          Next →
        </Link>
      ) : null}
    </nav>
  );
}
