'use client';

/**
 * Filter/sort/search bar for /browse. Push URL changes via Next router so
 * the server component re-runs and refetches Typesense.
 *
 * Free-text query is debounced (350ms). Selects + checkbox commit
 * immediately. The reset button just navigates back to /browse with no
 * params.
 */
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/cn';

interface FacetBucket {
  value: string;
  count: number;
}
interface Facet {
  field: string;
  counts: FacetBucket[];
}

interface Props {
  initialQ: string;
  initialSort: string;
  initialCategory: string;
  initialLevel: string;
  initialIsFree: boolean;
  facets: Facet[];
}

const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'popular', label: 'Most popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'rating', label: 'Top rated' },
] as const;

const LEVEL_OPTIONS = [
  { value: '', label: 'All levels' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
] as const;

export function SearchControls({
  initialQ,
  initialSort,
  initialCategory,
  initialLevel,
  initialIsFree,
  facets,
}: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  const [q, setQ] = useState(initialQ);
  // Sync local input if the URL changes from elsewhere (e.g. back button).
  useEffect(() => {
    setQ(initialQ);
  }, [initialQ]);

  const categoryOptions = useMemo(() => {
    const f = facets.find((x) => x.field === 'category');
    return f?.counts ?? [];
  }, [facets]);

  function pushParams(updates: Record<string, string | null>): void {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    next.delete('page');
    startTransition(() => {
      router.push(`/browse?${next.toString()}`);
    });
  }

  // Debounce free-text query.
  useEffect(() => {
    if (q === initialQ) return;
    const t = setTimeout(() => pushParams({ q: q.trim() || null }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="mt-6 flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search courses, instructors, topics…"
          className="input flex-1"
          aria-label="Search query"
        />
        <select
          value={initialSort}
          onChange={(e) => pushParams({ sort: e.target.value })}
          className="input sm:w-48"
          aria-label="Sort"
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <select
          value={initialLevel}
          onChange={(e) => pushParams({ level: e.target.value || null })}
          className="input w-44"
          aria-label="Level"
        >
          {LEVEL_OPTIONS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>

        <select
          value={initialCategory}
          onChange={(e) => pushParams({ category: e.target.value || null })}
          className="input w-56"
          aria-label="Category"
        >
          <option value="">All categories</option>
          {categoryOptions.map((b) => (
            <option key={b.value} value={b.value}>
              {b.value} ({b.count})
            </option>
          ))}
        </select>

        <label
          className={cn(
            'flex cursor-pointer items-center gap-2 rounded-xs border border-border-subtle px-3 py-1.5',
            initialIsFree
              ? 'bg-accent/15 text-accent'
              : 'text-text-secondary',
          )}
        >
          <input
            type="checkbox"
            checked={initialIsFree}
            onChange={(e) =>
              pushParams({ isFree: e.target.checked ? 'true' : null })
            }
            className="accent-accent"
          />
          Free only
        </label>

        {(initialQ ||
          initialCategory ||
          initialLevel ||
          initialIsFree ||
          initialSort !== 'relevance') && (
          <button
            type="button"
            onClick={() => router.push('/browse')}
            className="text-xs text-text-muted hover:text-text-primary"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
