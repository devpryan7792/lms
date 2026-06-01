import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { Button } from '@/components/Button';

interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  description: string;
  isEnrolled: boolean;
  sections: Array<{
    id: string;
    title: string;
    lessons: Array<{
      id: string;
      title: string;
      type: 'TEXT' | 'PDF' | 'QUIZ' | 'VIDEO';
      durationSeconds: number | null;
      isPreview: boolean;
    }>;
  }>;
}

interface PageProps {
  params: Promise<{ courseSlug: string }>;
}

/**
 * /learn/:courseSlug — enrolled student landing page.
 *
 * Redirects:
 *  - unauthenticated → /auth/login?next=/learn/:slug
 *  - authenticated but not enrolled → back to the public /courses/:slug
 *    (the public page does the enrollment CTA).
 *  - enrolled → first lesson in the curriculum
 */
export default async function LearnLanding({ params }: PageProps) {
  const { courseSlug } = await params;

  let course: CourseDetail;
  try {
    course = await apiServer<CourseDetail>(`/api/courses/${courseSlug}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    if (err instanceof ApiError && err.status === 401) {
      redirect(`/auth/login?next=/learn/${courseSlug}`);
    }
    throw err;
  }

  if (!course.isEnrolled) {
    redirect(`/courses/${courseSlug}`);
  }

  const firstLesson = course.sections
    .flatMap((s) => s.lessons)
    .find(() => true);

  if (firstLesson) {
    redirect(`/learn/${courseSlug}/${firstLesson.id}`);
  }

  // Course has no lessons yet — explain.
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-6 py-16 text-center">
      <h1 className="text-2xl font-semibold">{course.title}</h1>
      <p className="text-text-muted">
        This course doesn&apos;t have any lessons yet. Check back later.
      </p>
      <div className="mx-auto">
        <Link href="/dashboard">
          <Button variant="ghost">Back to dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
