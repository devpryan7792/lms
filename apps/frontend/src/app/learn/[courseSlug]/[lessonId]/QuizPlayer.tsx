'use client';

/**
 * Quiz attempt UI for a QUIZ-type lesson.
 *
 * On mount fetches GET /api/proxy/quizzes/lessons/:lessonId/quiz to
 * pull the student-facing quiz (no correctIdx field). User picks one
 * option per question and submits to
 * POST /api/proxy/quizzes/:quizId/attempts. The backend scores
 * server-side, returns { scorePercent, correct, total, answers }
 * (per-question is/isCorrect). We surface red/green badges on each
 * question after submission. Lesson progress is updated by the
 * backend in the same $transaction (lessons sidebar will refresh on
 * router.refresh()).
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';
import { cn } from '@/lib/cn';

interface QuizOption {
  id: string;
  text: string;
  position: number;
}

interface QuizQuestion {
  id: string;
  text: string;
  type: 'MCQ' | 'TRUE_FALSE';
  position: number;
  options: QuizOption[];
  // present only when viewer === 'owner'
  correctIdx?: number;
}

interface QuizPayload {
  id: string;
  lessonId: string;
  title: string;
  maxAttempts: number;
  questions: QuizQuestion[];
}

interface QuizResponse {
  quiz: QuizPayload;
  access: 'owner' | 'preview' | 'enrolled';
  canAttempt: boolean;
}

interface AttemptResult {
  id: string;
  scorePercent: number;
  correct: number;
  total: number;
  answers: Array<{
    questionId: string;
    selectedIdx: number;
    isCorrect: boolean;
  }>;
}

interface AttemptListItem {
  id: string;
  scorePercent: number;
  submittedAt: string;
}

export function QuizPlayer({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const [state, setState] = useState<
    | { phase: 'loading' }
    | { phase: 'error'; message: string }
    | { phase: 'ready'; data: QuizResponse; history: AttemptListItem[] }
  >({ phase: 'loading' });
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const quizRes = await fetch(
          `/api/proxy/quizzes/lessons/${lessonId}/quiz`,
        );
        if (!quizRes.ok) {
          const body = (await quizRes.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(
            body.error ?? `${quizRes.status} ${quizRes.statusText}`,
          );
        }
        const data = (await quizRes.json()) as QuizResponse;

        const historyRes = await fetch(
          `/api/proxy/quizzes/${data.quiz.id}/attempts/mine`,
        );
        const history = historyRes.ok
          ? ((await historyRes.json()) as { items: AttemptListItem[] }).items
          : [];

        if (active) setState({ phase: 'ready', data, history });
      } catch (e) {
        if (active) {
          setState({
            phase: 'error',
            message: e instanceof Error ? e.message : String(e),
          });
        }
      }
    })();
    return (): void => {
      active = false;
    };
  }, [lessonId]);

  async function submit(quizId: string, questions: QuizQuestion[]) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/proxy/quizzes/${quizId}/attempts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          answers: questions.map((q) => ({
            questionId: q.id,
            selectedIdx: picks[q.id] ?? -1,
          })),
        }),
      });
      const body = (await res.json()) as AttemptResult & { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? `${res.status} ${res.statusText}`);
      }
      setResult(body);
      router.refresh(); // pull updated LessonProgress for the sidebar
    } catch (e) {
      setState({
        phase: 'error',
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (state.phase === 'loading') {
    return (
      <div className="card text-sm text-text-muted">Loading quiz…</div>
    );
  }
  if (state.phase === 'error') {
    return (
      <div className="card text-sm text-danger-text">
        Couldn&apos;t load quiz: {state.message}
      </div>
    );
  }

  const { quiz, canAttempt } = state.data;
  const reachedMax =
    quiz.maxAttempts > 0 && state.history.length >= quiz.maxAttempts;
  const allAnswered = quiz.questions.every((q) => typeof picks[q.id] === 'number');
  const resultByQuestion = new Map(
    (result?.answers ?? []).map((a) => [a.questionId, a]),
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-baseline justify-between">
        <h2 className="text-xl font-semibold">{quiz.title}</h2>
        <span className="font-mono text-xs text-text-muted">
          {quiz.questions.length} question
          {quiz.questions.length === 1 ? '' : 's'}
          {quiz.maxAttempts > 0
            ? ` · ${state.history.length}/${quiz.maxAttempts} attempts`
            : ''}
        </span>
      </header>

      {result ? (
        <div
          className={cn(
            'rounded-lg border p-4',
            result.scorePercent >= 70
              ? 'border-success-border bg-success-bg text-success-text'
              : 'border-danger-border bg-danger-bg text-danger-text',
          )}
        >
          You scored <strong>{result.scorePercent}%</strong> ({result.correct}
          /{result.total} correct).
        </div>
      ) : null}

      <ol className="flex flex-col gap-5">
        {quiz.questions.map((q, idx) => {
          const submittedAnswer = resultByQuestion.get(q.id);
          return (
            <li
              key={q.id}
              className="rounded-lg border border-border-subtle bg-bg-subtle p-4"
            >
              <div className="mb-3 flex items-baseline gap-2">
                <span className="font-mono text-xs text-text-muted">
                  Q{idx + 1}
                </span>
                <p className="text-sm font-medium text-text-primary">{q.text}</p>
                {submittedAnswer ? (
                  <span
                    className={cn(
                      'ml-auto rounded-xs px-2 py-0.5 text-[10px] uppercase',
                      submittedAnswer.isCorrect
                        ? 'bg-success-bg text-success-text'
                        : 'bg-danger-bg text-danger-text',
                    )}
                  >
                    {submittedAnswer.isCorrect ? 'Correct' : 'Wrong'}
                  </span>
                ) : null}
              </div>

              <ul className="flex flex-col gap-1.5">
                {q.options.map((opt, optIdx) => {
                  const isPicked = picks[q.id] === optIdx;
                  const wasCorrect =
                    submittedAnswer?.isCorrect && isPicked;
                  const wasWrong =
                    submittedAnswer && !submittedAnswer.isCorrect && isPicked;
                  return (
                    <li key={opt.id}>
                      <label
                        className={cn(
                          'flex cursor-pointer items-center gap-2 rounded-xs border border-border-subtle px-3 py-2 text-sm',
                          isPicked
                            ? 'border-accent bg-bg-emphasis'
                            : 'hover:bg-bg-muted',
                          wasCorrect && 'border-success-border bg-success-bg',
                          wasWrong && 'border-danger-border bg-danger-bg',
                        )}
                      >
                        <input
                          type="radio"
                          name={q.id}
                          disabled={Boolean(result)}
                          checked={isPicked}
                          onChange={() =>
                            setPicks((p) => ({ ...p, [q.id]: optIdx }))
                          }
                          className="accent-accent"
                        />
                        <span>{opt.text}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>

      <footer className="flex items-center gap-3">
        {!canAttempt ? (
          <p className="text-sm text-text-muted">
            Enroll to take this quiz.
          </p>
        ) : reachedMax ? (
          <p className="text-sm text-text-muted">
            You&apos;ve used all {quiz.maxAttempts} attempts.
          </p>
        ) : result ? (
          <Button
            variant="ghost"
            onClick={() => {
              setResult(null);
              setPicks({});
            }}
            disabled={reachedMax}
          >
            Try again
          </Button>
        ) : (
          <Button
            onClick={() => submit(quiz.id, quiz.questions)}
            disabled={!allAnswered || submitting}
          >
            {submitting ? 'Submitting…' : 'Submit answers'}
          </Button>
        )}
        {state.history.length > 0 ? (
          <span className="text-xs text-text-muted">
            Best:{' '}
            {Math.max(...state.history.map((h) => h.scorePercent)).toFixed(0)}%
          </span>
        ) : null}
      </footer>
    </div>
  );
}
