'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';
import { Input, Select, Textarea } from '@/components/Input';
import { Uploader } from '@/components/Uploader';

type LessonType = 'VIDEO' | 'PDF' | 'TEXT' | 'QUIZ' | 'ASSIGNMENT';
type LessonStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'ERROR';

interface Lesson {
  id: string;
  title: string;
  position: number;
  type: LessonType;
  isPreview: boolean;
  status: LessonStatus;
}

interface Section {
  id: string;
  title: string;
  position: number;
  lessons: Lesson[];
}

interface CourseDetail {
  id: string;
  title: string;
  description: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  language: string;
  priceCents: number;
  isFree: boolean;
  sections: Section[];
}

const LEVEL_OPTIONS = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
];

const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'ARCHIVED', label: 'Archived' },
];

const LESSON_TYPE_OPTIONS = [
  { value: 'TEXT', label: 'Text (rich-text article)' },
  { value: 'VIDEO', label: 'Video (HLS stream)' },
  { value: 'PDF', label: 'PDF (downloadable)' },
  { value: 'QUIZ', label: 'Quiz' },
];

const STATUS_TONE: Record<LessonStatus, string> = {
  PENDING: 'bg-bg-emphasis text-text-secondary',
  PROCESSING: 'bg-warning-bg text-warning-text',
  READY: 'bg-success-bg text-success-text',
  ERROR: 'bg-danger-bg text-danger-text',
};

async function apiCall<T>(
  path: string,
  init: RequestInit & { method: string },
): Promise<T> {
  const res = await fetch(`/api/proxy${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function CourseEditor({ course }: { course: CourseDetail }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [meta, setMeta] = useState({
    title: course.title,
    description: course.description,
    level: course.level,
    language: course.language,
    isFree: course.isFree,
    priceUsd: (course.priceCents / 100).toFixed(2),
    status: course.status,
  });
  const [sections, setSections] = useState<Section[]>(course.sections);
  const [error, setError] = useState<string | null>(null);
  const [savingMeta, setSavingMeta] = useState(false);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function saveMeta(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingMeta(true);
    try {
      const priceCents = meta.isFree
        ? 0
        : Math.max(0, Math.round(Number(meta.priceUsd) * 100));
      await apiCall(`/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: meta.title,
          description: meta.description,
          level: meta.level,
          language: meta.language,
          isFree: meta.isFree,
          priceCents,
          status: meta.status,
        }),
      });
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingMeta(false);
    }
  }

  async function addSection() {
    const title = window.prompt('Section title');
    if (!title) return;
    try {
      const created = await apiCall<{ id: string; title: string; position: number }>(
        `/courses/${course.id}/sections`,
        { method: 'POST', body: JSON.stringify({ title }) },
      );
      setSections((prev) => [...prev, { ...created, lessons: [] }]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function deleteSection(sectionId: string) {
    if (!window.confirm('Delete this section and all its lessons?')) return;
    try {
      await apiCall(`/courses/${course.id}/sections/${sectionId}`, {
        method: 'DELETE',
      });
      setSections((prev) => prev.filter((s) => s.id !== sectionId));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function deleteCourse() {
    if (
      !window.confirm(
        'Delete this course? All sections, lessons, and enrollments will be removed.',
      )
    ) {
      return;
    }
    try {
      await apiCall(`/courses/${course.id}`, { method: 'DELETE' });
      router.push('/instructor');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {error && (
        <p className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-text">
          {error}
        </p>
      )}

      {/* ─── Course meta ────────────────────────────────────── */}
      <section className="card flex flex-col gap-5">
        <h2 className="text-lg font-semibold">Details</h2>
        <form onSubmit={saveMeta} className="flex flex-col gap-4">
          <Input
            name="title"
            label="Title"
            value={meta.title}
            onChange={(e) => setMeta({ ...meta, title: e.target.value })}
            required
          />
          <Textarea
            name="description"
            label="Description"
            value={meta.description}
            onChange={(e) => setMeta({ ...meta, description: e.target.value })}
            required
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              name="level"
              label="Level"
              value={meta.level}
              onChange={(e) =>
                setMeta({ ...meta, level: e.target.value as typeof meta.level })
              }
              options={LEVEL_OPTIONS}
            />
            <Input
              name="language"
              label="Language"
              value={meta.language}
              onChange={(e) => setMeta({ ...meta, language: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="mt-7 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={meta.isFree}
                onChange={(e) => setMeta({ ...meta, isFree: e.target.checked })}
                className="h-4 w-4 rounded border-border bg-bg-base accent-accent"
              />
              Free course
            </label>
            {!meta.isFree && (
              <Input
                name="price"
                label="Price (USD)"
                type="number"
                step="0.01"
                min={0}
                value={meta.priceUsd}
                onChange={(e) => setMeta({ ...meta, priceUsd: e.target.value })}
              />
            )}
          </div>
          <Select
            name="status"
            label="Status"
            value={meta.status}
            onChange={(e) =>
              setMeta({
                ...meta,
                status: e.target.value as typeof meta.status,
              })
            }
            options={STATUS_OPTIONS}
            hint="Publishing makes the course discoverable in the catalog (search wired in PR 7)."
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={savingMeta}>
              {savingMeta ? 'Saving…' : 'Save details'}
            </Button>
          </div>
        </form>
      </section>

      {/* ─── Curriculum ─────────────────────────────────────── */}
      <section className="card flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Curriculum</h2>
          <Button size="sm" variant="secondary" onClick={addSection}>
            + Section
          </Button>
        </div>
        {sections.length === 0 ? (
          <p className="text-sm text-text-muted">
            No sections yet. Add a section to start building lessons.
          </p>
        ) : (
          <ol className="flex flex-col gap-4">
            {sections.map((section, idx) => (
              <SectionRow
                key={section.id}
                idx={idx}
                courseId={course.id}
                section={section}
                onUpdate={(updated) =>
                  setSections((prev) =>
                    prev.map((s) => (s.id === updated.id ? updated : s)),
                  )
                }
                onDelete={() => deleteSection(section.id)}
                onError={setError}
              />
            ))}
          </ol>
        )}
      </section>

      {/* ─── Danger zone ────────────────────────────────────── */}
      <section className="card flex flex-col gap-3 border-danger-border">
        <h2 className="text-lg font-semibold">Delete course</h2>
        <p className="text-sm text-text-muted">
          Removes the course, its sections, lessons, and related rows. This
          cannot be undone.
        </p>
        <div>
          <Button variant="ghost" size="sm" onClick={deleteCourse}>
            Delete course permanently
          </Button>
        </div>
      </section>
    </div>
  );
}

function SectionRow({
  idx,
  courseId,
  section,
  onUpdate,
  onDelete,
  onError,
}: {
  idx: number;
  courseId: string;
  section: Section;
  onUpdate: (s: Section) => void;
  onDelete: () => void;
  onError: (msg: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonType, setNewLessonType] =
    useState<'TEXT' | 'QUIZ' | 'VIDEO' | 'PDF'>('TEXT');

  async function createLesson(e: React.FormEvent) {
    e.preventDefault();
    if (!newLessonTitle.trim()) return;
    try {
      const created = await apiCall<Lesson>(
        `/lessons/sections/${section.id}`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: newLessonTitle.trim(),
            type: newLessonType,
          }),
        },
      );
      onUpdate({
        ...section,
        lessons: [...section.lessons, created],
      });
      setNewLessonTitle('');
      setNewLessonType('TEXT');
      setCreating(false);
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function deleteLesson(lessonId: string) {
    if (!window.confirm('Delete this lesson?')) return;
    try {
      await apiCall(`/lessons/${lessonId}`, { method: 'DELETE' });
      onUpdate({
        ...section,
        lessons: section.lessons.filter((l) => l.id !== lessonId),
      });
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <li className="rounded-md border border-border-subtle bg-bg-subtle p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-xs text-text-muted">
            {String(idx + 1).padStart(2, '0')}
          </span>
          <h3 className="text-base font-medium">{section.title}</h3>
        </div>
        <Button size="sm" variant="ghost" onClick={onDelete}>
          Delete
        </Button>
      </div>

      <ul className="mt-3 flex flex-col gap-1.5 text-sm">
        {section.lessons.length === 0 ? (
          <li className="text-text-muted">No lessons in this section yet.</li>
        ) : (
          section.lessons.map((lesson) => (
            <li
              key={lesson.id}
              className="flex flex-col gap-2 rounded-xs px-2 py-1.5 hover:bg-bg-muted"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="rounded-xs bg-bg-emphasis px-1.5 py-0.5 text-[10px] uppercase text-text-secondary">
                    {lesson.type}
                  </span>
                  <span>{lesson.title}</span>
                  <span
                    className={`rounded-xs px-1.5 py-0.5 text-[10px] uppercase ${STATUS_TONE[lesson.status]}`}
                  >
                    {lesson.status}
                  </span>
                </span>
                <button
                  onClick={() => deleteLesson(lesson.id)}
                  className="text-xs text-text-muted hover:text-danger-text"
                  type="button"
                >
                  Remove
                </button>
              </div>
              {lesson.type === 'VIDEO' && (
                <Uploader
                  lessonId={lesson.id}
                  kind="video"
                  accept="video/*"
                  onComplete={() => {
                    // The status updates async via the worker; show
                    // PROCESSING immediately, refresh server-rendered
                    // page to pick up READY on next render.
                    onUpdate({
                      ...section,
                      lessons: section.lessons.map((l) =>
                        l.id === lesson.id ? { ...l, status: 'PROCESSING' } : l,
                      ),
                    });
                  }}
                />
              )}
              {lesson.type === 'PDF' && (
                <Uploader
                  lessonId={lesson.id}
                  kind="pdf"
                  accept="application/pdf"
                  onComplete={() => {
                    onUpdate({
                      ...section,
                      lessons: section.lessons.map((l) =>
                        l.id === lesson.id ? { ...l, status: 'READY' } : l,
                      ),
                    });
                  }}
                />
              )}
              {lesson.type === 'QUIZ' && (
                <Link
                  href={`/instructor/lessons/${lesson.id}/quiz`}
                  className="text-xs text-accent underline underline-offset-4 hover:text-accent-strong"
                >
                  Edit quiz questions →
                </Link>
              )}
            </li>
          ))
        )}
      </ul>

      {creating ? (
        <form
          onSubmit={createLesson}
          className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <Input
            name={`lesson-title-${section.id}`}
            label="Lesson title"
            value={newLessonTitle}
            onChange={(e) => setNewLessonTitle(e.target.value)}
            placeholder="What does this lesson cover?"
            autoFocus
          />
          <Select
            name={`lesson-type-${section.id}`}
            label="Type"
            value={newLessonType}
            onChange={(e) =>
              setNewLessonType(
                e.target.value as 'TEXT' | 'QUIZ' | 'VIDEO' | 'PDF',
              )
            }
            options={LESSON_TYPE_OPTIONS.map(({ value, label }) => ({
              value,
              label,
            }))}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Add
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setCreating(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setCreating(true)}
          >
            + Add lesson
          </Button>
        </div>
      )}

      <p className="mt-2 text-xs text-text-muted">
        Video lessons ship in PR 5 (chunked upload + HLS worker). Suppress for
        now.
        {/* keeps courseId referenced for future inline edit RPCs */}
        <span className="hidden">{courseId}</span>
      </p>
    </li>
  );
}
