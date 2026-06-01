import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { CourseEditor } from './CourseEditor';

interface CourseDetail {
  id: string;
  title: string;
  slug: string;
  description: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  language: string;
  priceCents: number;
  isFree: boolean;
  thumbnailUrl: string | null;
  sections: Array<{
    id: string;
    title: string;
    position: number;
    lessons: Array<{
      id: string;
      title: string;
      position: number;
      type: 'VIDEO' | 'PDF' | 'TEXT' | 'QUIZ' | 'ASSIGNMENT';
      isPreview: boolean;
      status: 'PENDING' | 'PROCESSING' | 'READY' | 'ERROR';
    }>;
  }>;
}

interface EditCoursePageProps {
  params: Promise<{ id: string }>;
}

export default async function EditCoursePage({ params }: EditCoursePageProps) {
  const { id } = await params;

  let course: CourseDetail;
  try {
    course = await apiServer<CourseDetail>(`/api/courses/${id}`);
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 401) redirect('/auth/login');
      if (err.status === 404) notFound();
    }
    throw err;
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/instructor"
            className="text-sm text-text-muted hover:text-text-primary"
          >
            ← All courses
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            {course.title}
          </h1>
        </div>
      </div>

      <div className="mt-8">
        <CourseEditor course={course} />
      </div>
    </div>
  );
}
