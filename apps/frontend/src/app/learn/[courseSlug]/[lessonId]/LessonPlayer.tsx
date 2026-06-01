'use client';

/**
 * Course-player shell:
 *   ┌──────────────┬───────────────────────────────┐
 *   │ curriculum   │   active lesson body          │
 *   │ (sticky)     │   - VIDEO  -> HlsPlayer        │
 *   │              │   - PDF    -> <object> embed   │
 *   │              │   - TEXT   -> prose            │
 *   │              │   - QUIZ   -> placeholder      │
 *   └──────────────┴───────────────────────────────┘
 *
 * For video lessons the player POSTs progress every 5s to
 * /api/proxy/lessons/:id/progress. The backend is monotonic on
 * watchedSeconds, so we can safely send raw current-time floor.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { Button } from '@/components/Button';
import { HlsPlayer } from '@/components/HlsPlayer';

type LessonType = 'TEXT' | 'PDF' | 'QUIZ' | 'VIDEO';

interface CurriculumLesson {
  id: string;
  title: string;
  type: LessonType;
  durationSeconds: number | null;
  isPreview: boolean;
}

interface CurriculumSection {
  id: string;
  title: string;
  lessons: CurriculumLesson[];
}

interface CoursePayload {
  slug: string;
  title: string;
  sections: CurriculumSection[];
}

interface LessonPayload {
  id: string;
  title: string;
  type: LessonType;
  status: 'PENDING' | 'PROCESSING' | 'READY' | 'ERROR';
  durationSeconds: number | null;
  contentText: string | null;
  pdfUrl: string | null;
  hlsPlaylistUrl: string | null;
  thumbnailUrl: string | null;
  access: 'owner' | 'preview' | 'enrolled';
  progress: { watchedSeconds: number; completed: boolean };
}

function fmtDuration(seconds: number | null): string {
  if (!seconds) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function postProgress(
  lessonId: string,
  watchedSeconds: number,
  completed?: boolean,
): Promise<void> {
  await fetch(`/api/proxy/lessons/${lessonId}/progress`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ watchedSeconds, completed }),
  });
}

export function LessonPlayer({
  course,
  lesson,
}: {
  course: CoursePayload;
  lesson: LessonPayload;
}) {
  const router = useRouter();
  const [completed, setCompleted] = useState(lesson.progress.completed);

  // When the user navigates to a new lesson via the sidebar, react
  // syncs the prop change to local state.
  useEffect(() => {
    setCompleted(lesson.progress.completed);
  }, [lesson.id, lesson.progress.completed]);

  async function markComplete() {
    setCompleted(true);
    try {
      await postProgress(
        lesson.id,
        Math.max(lesson.progress.watchedSeconds, lesson.durationSeconds ?? 0),
        true,
      );
      router.refresh();
    } catch {
      setCompleted(lesson.progress.completed);
    }
  }

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[280px_1fr]">
      {/* ── Curriculum sidebar ─────────────────────────────── */}
      <aside className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
        <div className="mb-3 flex flex-col gap-1">
          <Link
            href={`/courses/${course.slug}`}
            className="text-xs text-text-muted hover:text-text-primary"
          >
            ← {course.title}
          </Link>
        </div>
        <nav className="flex flex-col gap-4">
          {course.sections.map((section, sIdx) => (
            <div key={section.id}>
              <h2 className="mb-1.5 text-xs uppercase tracking-wide text-text-muted">
                {String(sIdx + 1).padStart(2, '0')} · {section.title}
              </h2>
              <ul className="flex flex-col gap-0.5">
                {section.lessons.map((l) => {
                  const isActive = l.id === lesson.id;
                  return (
                    <li key={l.id}>
                      <Link
                        href={`/learn/${course.slug}/${l.id}`}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xs px-2 py-1.5 text-sm',
                          isActive
                            ? 'bg-accent/15 text-text-primary'
                            : 'text-text-secondary hover:bg-bg-muted',
                        )}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span className="rounded-xs bg-bg-emphasis px-1 py-0.5 text-[10px] uppercase text-text-secondary">
                            {l.type}
                          </span>
                          <span className="truncate">{l.title}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-text-muted">
                          {fmtDuration(l.durationSeconds)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      {/* ── Lesson body ────────────────────────────────────── */}
      <section className="flex flex-col gap-4">
        <header className="flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-semibold">{lesson.title}</h1>
          <Button
            size="sm"
            variant={completed ? 'ghost' : 'primary'}
            onClick={markComplete}
            disabled={completed}
          >
            {completed ? 'Completed' : 'Mark complete'}
          </Button>
        </header>

        <LessonBody lesson={lesson} />
      </section>
    </div>
  );
}

function LessonBody({ lesson }: { lesson: LessonPayload }) {
  if (lesson.type === 'VIDEO') {
    if (lesson.status === 'PROCESSING' || lesson.status === 'PENDING') {
      return (
        <div className="card flex aspect-video items-center justify-center bg-bg-subtle">
          <p className="text-sm text-text-muted">
            Video is still processing. This usually takes a minute or two
            after upload &mdash; refresh shortly.
          </p>
        </div>
      );
    }
    if (lesson.status === 'ERROR' || !lesson.hlsPlaylistUrl) {
      return (
        <div className="card flex aspect-video items-center justify-center bg-danger-bg">
          <p className="text-sm text-danger-text">
            Video failed to process. Re-upload it from the editor.
          </p>
        </div>
      );
    }
    return (
      <HlsPlayer
        src={`/api/proxy${lesson.hlsPlaylistUrl.replace(/^\/api/, '')}`}
        startSeconds={lesson.progress.watchedSeconds}
        poster={lesson.thumbnailUrl}
        onProgress={(t) => {
          void postProgress(lesson.id, t);
        }}
      />
    );
  }

  if (lesson.type === 'PDF') {
    if (!lesson.pdfUrl) {
      return (
        <p className="text-sm text-text-muted">
          PDF hasn&apos;t been uploaded for this lesson yet.
        </p>
      );
    }
    return (
      <object
        data={lesson.pdfUrl}
        type="application/pdf"
        className="h-[80vh] w-full rounded-lg bg-black"
      >
        <p>
          Your browser can&apos;t preview PDFs inline.{' '}
          <a href={lesson.pdfUrl} className="text-accent underline">
            Download the PDF
          </a>
          .
        </p>
      </object>
    );
  }

  if (lesson.type === 'TEXT') {
    return (
      <article className="prose prose-invert max-w-none whitespace-pre-wrap rounded-lg border border-border-subtle bg-bg-subtle p-6 text-sm leading-7 text-text-primary">
        {lesson.contentText ?? 'This lesson has no text yet.'}
      </article>
    );
  }

  // QUIZ — handled in PR 9.
  return (
    <div className="card text-sm text-text-muted">
      Quiz lessons are wired up in PR 9.
    </div>
  );
}
