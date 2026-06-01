/**
 * /checkout/:courseSlug — Stripe Elements checkout page.
 *
 * Server component bootstrap:
 *   1. Fetch the public course payload (slug → id, price, free flag).
 *   2. Hand off to <CheckoutClient /> which calls
 *      POST /api/proxy/payments/intent to mint a PaymentIntent and
 *      mounts Stripe's <PaymentElement />.
 *
 * Redirect rules:
 *   - 401   -> /auth/login?next=/checkout/:slug
 *   - free  -> /courses/:slug   (free courses use POST /enrollments)
 *   - 404   -> notFound()
 */
import { notFound, redirect } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { CheckoutClient } from './CheckoutClient';

interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  instructorName: string;
  priceCents: number;
  isFree: boolean;
  isEnrolled: boolean;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
}

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  const { courseSlug } = await params;

  let course: CourseDetail;
  try {
    course = await apiServer<CourseDetail>(`/api/courses/${courseSlug}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      redirect(`/auth/login?next=/checkout/${courseSlug}`);
    }
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }

  if (course.status !== 'PUBLISHED') notFound();
  if (course.isFree) redirect(`/courses/${courseSlug}`);
  if (course.isEnrolled) redirect(`/learn/${courseSlug}`);

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-6 py-12 lg:grid-cols-[1fr_360px]">
      <CheckoutClient
        courseId={course.id}
        courseSlug={course.slug}
        priceCents={course.priceCents}
        title={course.title}
      />
      <aside className="card h-fit">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-secondary">
          Order summary
        </h2>
        <div className="mt-4 flex flex-col gap-1">
          <p className="text-base font-medium">{course.title}</p>
          <p className="text-xs text-text-muted">By {course.instructorName}</p>
        </div>
        <hr className="my-4 border-border-subtle" />
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-text-secondary">Total</span>
          <span className="font-mono text-xl">
            ${(course.priceCents / 100).toFixed(2)}
          </span>
        </div>
      </aside>
    </div>
  );
}
