'use client';

/**
 * Post-Stripe-confirm landing page.
 *
 * Stripe's confirmPayment redirects here once the PaymentIntent is
 * confirmed. The Enrollment row is created by the webhook → Temporal
 * workflow, which is asynchronous. We poll
 * GET /api/proxy/enrollments/course/:slug until it flips to true (or
 * 30s timeout), then route to /learn/:slug.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';

const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 30_000;

export function CheckoutSuccessClient({ courseSlug }: { courseSlug: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<
    'waiting' | 'enrolled' | 'timeout' | 'error'
  >('waiting');

  useEffect(() => {
    let active = true;
    const start = Date.now();

    async function poll(): Promise<void> {
      try {
        const res = await fetch(
          `/api/proxy/enrollments/course/${encodeURIComponent(courseSlug)}`,
        );
        if (!active) return;
        if (res.ok) {
          const body = (await res.json()) as { enrolled?: boolean };
          if (body.enrolled) {
            setStatus('enrolled');
            // Tiny delay so the user can see the success state.
            setTimeout(() => router.push(`/learn/${courseSlug}`), 800);
            return;
          }
        }
      } catch {
        if (active) setStatus('error');
        return;
      }

      if (Date.now() - start > POLL_TIMEOUT_MS) {
        if (active) setStatus('timeout');
        return;
      }
      setTimeout(poll, POLL_INTERVAL_MS);
    }

    void poll();
    return (): void => {
      active = false;
    };
  }, [courseSlug, router]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-6 py-16 text-center">
      {status === 'waiting' ? (
        <>
          <h1 className="text-2xl font-semibold">Payment received</h1>
          <p className="text-sm text-text-muted">
            Provisioning your enrollment… (this takes a few seconds)
          </p>
          <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-bg-subtle">
            <div className="h-full w-1/3 animate-pulse bg-accent" />
          </div>
        </>
      ) : null}

      {status === 'enrolled' ? (
        <>
          <h1 className="text-2xl font-semibold">You&apos;re in.</h1>
          <p className="text-sm text-text-muted">Redirecting to the course…</p>
        </>
      ) : null}

      {status === 'timeout' ? (
        <>
          <h1 className="text-2xl font-semibold">Still working on it…</h1>
          <p className="text-sm text-text-muted">
            Your payment went through but provisioning is taking longer than
            expected. Refresh this page in a minute, or check your dashboard.
          </p>
          <Link href="/dashboard">
            <Button variant="ghost">Go to dashboard</Button>
          </Link>
        </>
      ) : null}

      {status === 'error' ? (
        <>
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p className="text-sm text-danger-text">
            We couldn&apos;t confirm your enrollment. Contact support.
          </p>
        </>
      ) : null}
    </div>
  );
}
