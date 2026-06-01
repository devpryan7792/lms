import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { apiServer, ApiError } from '@/lib/api';
import { QuizEditor, type QuizQuestionEdit } from './QuizEditor';

interface LessonPayload {
  id: string;
  title: string;
  type: 'TEXT' | 'PDF' | 'QUIZ' | 'VIDEO' | 'ASSIGNMENT';
  // Bonus: included so the editor can render a "back" link
  section?: { course?: { id: string; title: string } };
}

interface QuizResponse {
  quiz: {
    id: string;
    lessonId: string;
    title: string;
    maxAttempts: number;
    questions: Array<QuizQuestionEdit & { correctIdx: number }>;
  };
  access: 'owner' | 'preview' | 'enrolled';
  canAttempt: boolean;
}

interface PageProps {
  params: Promise<{ lessonId: string }>;
}

/**
 * Instructor-only quiz authoring shell. Pulls the existing quiz (if
 * any) plus the parent lesson so we can render a useful breadcrumb.
 * The actual form is in QuizEditor (client component) since it manages
 * an array of questions/options client-side and only persists on Save.
 */
export default async function InstructorQuizPage({ params }: PageProps) {
  const { lessonId } = await params;

  let lesson: LessonPayload;
  try {
    lesson = await apiServer<LessonPayload>(`/api/lessons/${lessonId}`);
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 401) redirect('/auth/login');
      if (err.status === 403) redirect('/instructor');
      if (err.status === 404) notFound();
    }
    throw err;
  }

  if (lesson.type !== 'QUIZ') {
    return (
      <main className="mx-auto max-w-3xl px-6 py-12">
        <p className="text-sm text-danger-text">
          This lesson isn&apos;t a quiz lesson. Change its type to QUIZ in
          the course editor first.
        </p>
        <Link
          href={`/instructor/courses/${lesson.section?.course?.id ?? ''}/edit`}
          className="mt-3 inline-block text-sm text-accent underline"
        >
          ← Back to course editor
        </Link>
      </main>
    );
  }

  let initial: QuizResponse | null = null;
  try {
    initial = await apiServer<QuizResponse>(
      `/api/quizzes/lessons/${lessonId}/quiz`,
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      initial = null; // brand-new quiz
    } else {
      throw err;
    }
  }

  const course = lesson.section?.course;

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-6 flex flex-col gap-1">
        {course ? (
          <Link
            href={`/instructor/courses/${course.id}/edit`}
            className="text-xs text-text-muted hover:text-text-primary"
          >
            ← {course.title}
          </Link>
        ) : null}
        <h1 className="text-2xl font-semibold">
          Quiz · <span className="text-text-secondary">{lesson.title}</span>
        </h1>
      </header>
      <QuizEditor lessonId={lessonId} initial={initial?.quiz ?? null} />
    </main>
  );
}
