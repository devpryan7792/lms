import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { Button } from '@/components/Button';
import { EnrollButton } from './EnrollButton';

interface CourseDetail {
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
  reviewCount: number;
  isEnrolled: boolean;
  sections: Array<{
    id: string;
    title: string;
    lessons: Array<{
      id: string;
      title: string;
      type: string;
      isPreview: boolean;
      durationSeconds: number | null;
    }>;
  }>;
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

/**
 * /courses/[slug] — public course landing page.
 * Anonymous users see the course meta + curriculum overview + a CTA to
 * enroll. Real enrollment lands in PR 8 (Stripe + Temporal); the CTA
 * routes to /auth/login for now.
 */
export default async function CourseDetailPage({ params }: PageProps) {
  const { slug } = await params;

  let course: CourseDetail;
  try {
    course = await apiServer<CourseDetail>(`/api/courses/${slug}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <p className="text-sm text-text-muted">
        {course.category ?? 'Uncategorized'} · {course.level} ·{' '}
        {course.language}
      </p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight">
        {course.title}
      </h1>
      <p className="mt-3 text-text-secondary">{course.description}</p>
      <p className="mt-3 text-sm text-text-muted">
        By {course.instructorName} · ★ {course.averageRating.toFixed(1)} (
        {course.reviewCount}) · {course.enrollmentCount} enrolled
      </p>

      <div className="mt-8 flex items-center gap-4">
        {course.isEnrolled ? (
          <Link href={`/learn/${course.slug}`}>
            <Button>Resume learning</Button>
          </Link>
        ) : (
          <EnrollButton
            courseId={course.id}
            courseSlug={course.slug}
            isFree={course.isFree}
            priceCents={course.priceCents}
          />
        )}
      </div>

      <div className="mt-12">
        <h2 className="text-lg font-semibold">Curriculum</h2>
        <ol className="mt-4 flex flex-col gap-3">
          {course.sections.map((s, i) => (
            <li
              key={s.id}
              className="rounded-md border border-border-subtle bg-bg-subtle p-4"
            >
              <h3 className="text-sm font-semibold">
                <span className="mr-2 font-mono text-xs text-text-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
                {s.title}
              </h3>
              <ul className="mt-3 flex flex-col gap-1 text-sm text-text-secondary">
                {s.lessons.map((l) => (
                  <li key={l.id} className="flex items-center gap-2">
                    <span className="rounded-xs bg-bg-emphasis px-1.5 py-0.5 text-[10px] uppercase">
                      {l.type}
                    </span>
                    <span>{l.title}</span>
                    {l.isPreview && (
                      <span className="text-[10px] uppercase text-accent">
                        Preview
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
