'use client';

/**
 * Instructor quiz authoring form.
 *
 * State shape mirrors the backend QuizUpsertSchema:
 *   { title, maxAttempts, questions: [{ text, type, correctIdx, options? }] }
 *
 * On Save we PUT /api/proxy/quizzes/lessons/:lessonId which replaces
 * the quiz wholesale. Simpler than diffing question/option ids, and
 * Good Enough™ for a course-authoring flow.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';
import { Input, Select } from '@/components/Input';

type QType = 'MCQ' | 'TRUE_FALSE';

export interface QuizQuestionEdit {
  id?: string;
  text: string;
  type: QType;
  position: number;
  correctIdx: number;
  options: { id?: string; text: string; position: number }[];
}

interface InitialQuiz {
  id: string;
  lessonId: string;
  title: string;
  maxAttempts: number;
  questions: Array<QuizQuestionEdit & { correctIdx: number }>;
}

function blankQuestion(position: number): QuizQuestionEdit {
  return {
    text: '',
    type: 'MCQ',
    position,
    correctIdx: 0,
    options: [
      { text: '', position: 0 },
      { text: '', position: 1 },
    ],
  };
}

export function QuizEditor({
  lessonId,
  initial,
}: {
  lessonId: string;
  initial: InitialQuiz | null;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? 'Untitled quiz');
  const [maxAttempts, setMaxAttempts] = useState<number>(
    initial?.maxAttempts ?? 0,
  );
  const [questions, setQuestions] = useState<QuizQuestionEdit[]>(
    initial?.questions.map((q) => ({
      text: q.text,
      type: q.type,
      position: q.position,
      correctIdx: q.correctIdx,
      options:
        q.type === 'MCQ'
          ? q.options.map((o, idx) => ({
              text: o.text,
              position: idx,
            }))
          : [],
    })) ?? [blankQuestion(0)],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateQuestion(idx: number, patch: Partial<QuizQuestionEdit>) {
    setQuestions((qs) =>
      qs.map((q, i) => {
        if (i !== idx) return q;
        const next = { ...q, ...patch };
        // Switching to TRUE_FALSE clears options and clamps correctIdx.
        if (patch.type === 'TRUE_FALSE') {
          next.options = [];
          next.correctIdx = next.correctIdx > 1 ? 0 : next.correctIdx;
        }
        if (patch.type === 'MCQ' && (!next.options || next.options.length === 0)) {
          next.options = [
            { text: '', position: 0 },
            { text: '', position: 1 },
          ];
          next.correctIdx = 0;
        }
        return next;
      }),
    );
  }

  function updateOption(qIdx: number, oIdx: number, text: string) {
    setQuestions((qs) =>
      qs.map((q, i) => {
        if (i !== qIdx) return q;
        const opts = q.options.map((o, j) =>
          j === oIdx ? { ...o, text } : o,
        );
        return { ...q, options: opts };
      }),
    );
  }

  function addOption(qIdx: number) {
    setQuestions((qs) =>
      qs.map((q, i) =>
        i === qIdx
          ? {
              ...q,
              options: [
                ...q.options,
                { text: '', position: q.options.length },
              ],
            }
          : q,
      ),
    );
  }

  function removeOption(qIdx: number, oIdx: number) {
    setQuestions((qs) =>
      qs.map((q, i) => {
        if (i !== qIdx) return q;
        if (q.options.length <= 2) return q;
        const opts = q.options
          .filter((_, j) => j !== oIdx)
          .map((o, j) => ({ ...o, position: j }));
        let correctIdx = q.correctIdx;
        if (oIdx === q.correctIdx) correctIdx = 0;
        else if (oIdx < q.correctIdx) correctIdx -= 1;
        return { ...q, options: opts, correctIdx };
      }),
    );
  }

  function addQuestion() {
    setQuestions((qs) => [...qs, blankQuestion(qs.length)]);
  }

  function removeQuestion(idx: number) {
    setQuestions((qs) =>
      qs
        .filter((_, i) => i !== idx)
        .map((q, i) => ({ ...q, position: i })),
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/proxy/quizzes/lessons/${lessonId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title,
          maxAttempts,
          questions: questions.map((q) => ({
            text: q.text,
            type: q.type,
            correctIdx: q.correctIdx,
            ...(q.type === 'MCQ' && {
              options: q.options.map((o) => o.text),
            }),
          })),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `${res.status} ${res.statusText}`);
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="card flex flex-col gap-3">
        <Input
          name="quiz-title"
          label="Quiz title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Module 1 check-in"
        />
        <Input
          name="quiz-max-attempts"
          label="Max attempts per student (0 = unlimited)"
          type="number"
          min={0}
          max={50}
          value={maxAttempts}
          onChange={(e) => setMaxAttempts(Number(e.target.value) || 0)}
        />
      </section>

      <ol className="flex flex-col gap-4">
        {questions.map((q, idx) => (
          <li key={idx} className="card flex flex-col gap-3">
            <header className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-text-muted">
                Q{idx + 1}
              </span>
              <button
                type="button"
                onClick={() => removeQuestion(idx)}
                disabled={questions.length === 1}
                className="text-xs text-text-muted hover:text-danger-text disabled:opacity-30"
              >
                Remove question
              </button>
            </header>

            <Input
              name={`q-${idx}-text`}
              label="Question"
              value={q.text}
              onChange={(e) => updateQuestion(idx, { text: e.target.value })}
              placeholder="What is the capital of France?"
            />

            <Select
              name={`q-${idx}-type`}
              label="Type"
              value={q.type}
              onChange={(e) =>
                updateQuestion(idx, { type: e.target.value as QType })
              }
              options={[
                { value: 'MCQ', label: 'Multiple choice' },
                { value: 'TRUE_FALSE', label: 'True / False' },
              ]}
            />

            {q.type === 'MCQ' ? (
              <div className="flex flex-col gap-2">
                <span className="text-xs uppercase tracking-wide text-text-muted">
                  Options (pick the correct one)
                </span>
                {q.options.map((o, oIdx) => (
                  <div key={oIdx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`q-${idx}-correct`}
                      checked={q.correctIdx === oIdx}
                      onChange={() => updateQuestion(idx, { correctIdx: oIdx })}
                      className="accent-accent"
                      aria-label="Mark as correct answer"
                    />
                    <input
                      type="text"
                      value={o.text}
                      onChange={(e) => updateOption(idx, oIdx, e.target.value)}
                      placeholder={`Option ${oIdx + 1}`}
                      className="flex-1 rounded-xs border border-border-subtle bg-bg-emphasis px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeOption(idx, oIdx)}
                      disabled={q.options.length <= 2}
                      className="text-xs text-text-muted hover:text-danger-text disabled:opacity-30"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => addOption(idx)}
                  type="button"
                >
                  + Add option
                </Button>
              </div>
            ) : (
              <div className="flex gap-3 text-sm">
                <span className="text-xs uppercase tracking-wide text-text-muted">
                  Correct answer
                </span>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`q-${idx}-tf`}
                    checked={q.correctIdx === 0}
                    onChange={() => updateQuestion(idx, { correctIdx: 0 })}
                    className="accent-accent"
                  />
                  True
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`q-${idx}-tf`}
                    checked={q.correctIdx === 1}
                    onChange={() => updateQuestion(idx, { correctIdx: 1 })}
                    className="accent-accent"
                  />
                  False
                </label>
              </div>
            )}
          </li>
        ))}
      </ol>

      <div className="flex items-center gap-3">
        <Button variant="ghost" onClick={addQuestion} type="button">
          + Add question
        </Button>
        <span className="ml-auto text-xs text-text-muted">
          {questions.length} question{questions.length === 1 ? '' : 's'}
        </span>
        <Button onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save quiz'}
        </Button>
      </div>
      {error ? (
        <p className="text-sm text-danger-text">Save failed: {error}</p>
      ) : null}
    </div>
  );
}
