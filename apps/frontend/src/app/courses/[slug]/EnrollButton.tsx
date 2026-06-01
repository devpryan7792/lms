'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';

interface Props {
  courseId: string;
  courseSlug: string;
  isFree: boolean;
  priceCents: number;
}

/**
 * Enroll CTA.
 *  - Free: POST /api/proxy/enrollments → redirect to /learn/:slug
 *  - Paid: redirect to /checkout/:slug (Stripe Elements)
 *  - Unauthenticated: 401 from backend → kick to /auth/login?next=…
 */
export function EnrollButton({
  courseId,
  courseSlug,
  isFree,
  priceCents,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enroll() {
    // Paid path bypasses /api/enrollments entirely.
    if (!isFree) {
      router.push(`/checkout/${courseSlug}`);
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/proxy/enrollments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ courseId }),
      });
      if (res.status === 401) {
        router.push(`/auth/login?next=/courses/${courseSlug}`);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `${res.status} ${res.statusText}`);
      }
      router.push(`/learn/${courseSlug}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <Button onClick={enroll} disabled={busy}>
        {busy
          ? 'Enrolling…'
          : isFree
            ? 'Enrol for free'
            : `Buy — $${(priceCents / 100).toFixed(2)}`}
      </Button>
      {error ? <span className="text-xs text-danger-text">{error}</span> : null}
    </div>
  );
}
