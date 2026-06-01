'use client';

/**
 * Stripe Elements checkout (client).
 *
 *   1. POST /api/proxy/payments/intent { courseId } -> { clientSecret }
 *   2. Mount <Elements clientSecret> + <PaymentElement />
 *   3. On submit, stripe.confirmPayment({ return_url })
 *      The webhook (POST /api/webhooks/stripe) is what actually creates
 *      the Enrollment — the return_url just brings the user back into
 *      our UI. We poll /api/enrollments/course/:id from /checkout/success
 *      until the Temporal workflow finishes.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { Button } from '@/components/Button';
import { publicEnv } from '@/lib/env';

interface Props {
  courseId: string;
  courseSlug: string;
  priceCents: number;
  title: string;
}

const stripePromise: Promise<Stripe | null> | null = publicEnv
  .STRIPE_PUBLISHABLE_KEY
  ? loadStripe(publicEnv.STRIPE_PUBLISHABLE_KEY)
  : null;

export function CheckoutClient(props: Props) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/proxy/payments/intent', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ courseId: props.courseId }),
        });
        const body = (await res.json()) as {
          clientSecret?: string;
          alreadyEnrolled?: boolean;
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          throw new Error(body.error ?? `${res.status} ${res.statusText}`);
        }
        if (body.alreadyEnrolled) {
          setAlreadyEnrolled(true);
        } else if (body.clientSecret) {
          setClientSecret(body.clientSecret);
        } else {
          throw new Error('Stripe did not return a clientSecret');
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return (): void => {
      active = false;
    };
  }, [props.courseId]);

  if (!stripePromise) {
    return (
      <div className="card">
        <p className="text-sm text-danger-text">
          Stripe is not configured. Set
          <code className="mx-1 rounded-xs bg-bg-base px-1.5 py-0.5">
            NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
          </code>
          in <code>apps/frontend/.env.local</code>.
        </p>
      </div>
    );
  }

  if (alreadyEnrolled) {
    return (
      <div className="card">
        <p className="text-sm text-text-secondary">
          You&apos;re already enrolled in this course.{' '}
          <a
            href={`/learn/${props.courseSlug}`}
            className="text-accent underline"
          >
            Continue learning →
          </a>
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card border-danger-border bg-danger-bg">
        <p className="text-sm text-danger-text">{error}</p>
      </div>
    );
  }

  if (!clientSecret) {
    return (
      <div className="card">
        <p className="text-sm text-text-muted">Preparing checkout…</p>
      </div>
    );
  }

  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret,
        appearance: { theme: 'night', labels: 'floating' },
      }}
    >
      <PaymentForm
        priceCents={props.priceCents}
        courseSlug={props.courseSlug}
        title={props.title}
      />
    </Elements>
  );
}

function PaymentForm({
  priceCents,
  courseSlug,
  title,
}: {
  priceCents: number;
  courseSlug: string;
  title: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const returnUrl = useMemo(
    () =>
      `${typeof window === 'undefined' ? '' : window.location.origin}/checkout/${courseSlug}/success`,
    [courseSlug],
  );

  async function onSubmit(e: React.FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: returnUrl },
    });
    if (result.error) {
      setError(result.error.message ?? 'Payment failed');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold">Checkout</h1>
        <p className="mt-1 text-sm text-text-muted">{title}</p>
      </header>
      <PaymentElement />
      {error ? (
        <p className="text-sm text-danger-text">{error}</p>
      ) : null}
      <Button type="submit" disabled={!stripe || busy}>
        {busy ? 'Processing…' : `Pay $${(priceCents / 100).toFixed(2)}`}
      </Button>
      <p className="text-xs text-text-muted">
        Test card: 4242 4242 4242 4242 · any future expiry · any CVC
      </p>
    </form>
  );
}
