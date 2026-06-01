import { notFound, redirect } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { LessonPlayer } from './LessonPlayer';

interface CourseDetail {
  id: string;
  slug: string;
  title: string;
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

interface LessonPlayerPayload {
  id: string;
  sectionId: string;
  title: string;
  type: 'TEXT' | 'PDF' | 'QUIZ' | 'VIDEO';
  status: 'PENDING' | 'PROCESSING' | 'READY' | 'ERROR';
  durationSeconds: number | null;
  contentText: string | null;
  pdfUrl: string | null;
  hlsPlaylistUrl: string | null;
  thumbnailUrl: string | null;
  access: 'owner' | 'preview' | 'enrolled';
  progress: { watchedSeconds: number; completed: boolean };
}

interface PageProps {
  params: Promise<{ courseSlug: string; lessonId: string }>;
}

export default async function LessonPlayerPage({ params }: PageProps) {
  const { courseSlug, lessonId } = await params;

  let course: CourseDetail;
  let lesson: LessonPlayerPayload;
  try {
    [course, lesson] = await Promise.all([
      apiServer<CourseDetail>(`/api/courses/${courseSlug}`),
      apiServer<LessonPlayerPayload>(`/api/lessons/${lessonId}/player`),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      redirect(`/auth/login?next=/learn/${courseSlug}/${lessonId}`);
    }
    if (err instanceof ApiError && err.status === 404) notFound();
    if (err instanceof ApiError && err.status === 403) {
      redirect(`/courses/${courseSlug}`);
    }
    throw err;
  }

  return (
    <LessonPlayer
      course={{ slug: course.slug, title: course.title, sections: course.sections }}
      lesson={lesson}
    />
  );
}
