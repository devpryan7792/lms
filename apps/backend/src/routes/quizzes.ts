/**
 * /api/quizzes — instructor authoring + student attempts.
 *
 * Quiz schema (one quiz per QUIZ-type lesson):
 *   Quiz
 *     ├─ QuizQuestion (MCQ | TRUE_FALSE)
 *     │    ├─ correctIdx (zero-based; for TRUE_FALSE: 0=True, 1=False)
 *     │    └─ QuizOption[] (MCQ only)
 *     └─ QuizAttempt
 *          └─ QuizAnswer
 *
 * Endpoints
 *   GET    /lessons/:lessonId/quiz            student view (no correctIdx)
 *   PUT    /lessons/:lessonId                 instructor upsert (replace)
 *
 *   POST   /:quizId/attempts                  student submit answers -> scored attempt
 *   GET    /:quizId/attempts/mine             student's attempts
 *
 * Per AGENTS.md "Frontend Rules" / "API Rules":
 *   - All input validated via Zod (no manual)
 *   - The student-facing GET strips `correctIdx` so it can't be inspected
 *     in DevTools.
 *   - Scoring runs server-side in a single $transaction.
 *
 * Mounted under authMiddleware in apps/backend/src/index.ts so every
 * handler has a verified caller via getOrCreateDbUser(c).
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { getOrCreateDbUser } from '../lib/dbUser.js'
import { requireRole } from '../middleware/auth.js'

const quizzes = new Hono()

// ─── Schemas ────────────────────────────────────────────────────────────

const QuestionTypeSchema = z.enum(['MCQ', 'TRUE_FALSE'])

const QuestionUpsertSchema = z
  .object({
    text: z.string().min(1).max(1000),
    type: QuestionTypeSchema,
    // Zero-based index into `options` (MCQ) or {0=True,1=False} (TRUE_FALSE).
    correctIdx: z.number().int().nonnegative(),
    options: z.array(z.string().min(1).max(500)).optional(),
  })
  .superRefine((q, ctx) => {
    if (q.type === 'MCQ') {
      if (!q.options || q.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'MCQ questions require at least 2 options',
        })
      } else if (q.correctIdx >= q.options.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'correctIdx out of range for options',
        })
      }
    } else if (q.type === 'TRUE_FALSE') {
      if (q.correctIdx !== 0 && q.correctIdx !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'TRUE_FALSE correctIdx must be 0 (True) or 1 (False)',
        })
      }
    }
  })

const QuizUpsertSchema = z.object({
  title: z.string().min(1).max(160),
  maxAttempts: z.number().int().nonnegative().max(50).default(0),
  questions: z.array(QuestionUpsertSchema).min(1).max(50),
})

const AnswerSchema = z.object({
  questionId: z.string().cuid(),
  selectedIdx: z.number().int().nonnegative(),
})

const AttemptSubmitSchema = z.object({
  answers: z.array(AnswerSchema).min(1),
})

// ─── Helpers ────────────────────────────────────────────────────────────

/** Walk lesson → section → course to verify the caller owns the lesson. */
async function loadOwnedLesson(lessonId: string, ownerId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { section: { include: { course: true } } },
  })
  if (!lesson) throw new HTTPException(404, { message: 'Lesson not found' })
  if (lesson.section.course.instructorId !== ownerId) {
    throw new HTTPException(403, { message: 'Not your lesson' })
  }
  return lesson
}

/**
 * Resolve a viewer's access to a quiz's parent course:
 *  - 'owner'    — instructor of the course
 *  - 'preview'  — the parent lesson is marked isPreview
 *  - 'enrolled' — student has an Enrollment row
 *
 * Throws 403 otherwise. Returns the lesson + course + (if enrolled) the
 * enrollment for the score-recording path.
 */
async function loadQuizForViewer(quizId: string, viewerId: string) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: {
      lesson: { include: { section: { include: { course: true } } } },
    },
  })
  if (!quiz) throw new HTTPException(404, { message: 'Quiz not found' })

  const course = quiz.lesson.section.course
  if (course.instructorId === viewerId) {
    return { quiz, course, role: 'owner' as const, enrollment: null }
  }
  if (quiz.lesson.isPreview) {
    return { quiz, course, role: 'preview' as const, enrollment: null }
  }
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId: viewerId, courseId: course.id } },
  })
  if (!enrollment) throw new HTTPException(403, { message: 'Not enrolled' })
  return { quiz, course, role: 'enrolled' as const, enrollment }
}

// ─── Routes ─────────────────────────────────────────────────────────────

/**
 * GET /api/quizzes/lessons/:lessonId/quiz
 *
 * Student-facing payload. `correctIdx` is stripped so the answer key
 * never crosses the wire.
 */
quizzes.get('/lessons/:lessonId/quiz', async (c) => {
  const me = await getOrCreateDbUser(c)
  const lessonId = c.req.param('lessonId')

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      section: { include: { course: true } },
      quiz: {
        include: {
          questions: {
            orderBy: { position: 'asc' },
            include: { options: { orderBy: { position: 'asc' } } },
          },
        },
      },
    },
  })
  if (!lesson || !lesson.quiz) {
    throw new HTTPException(404, { message: 'Quiz not found' })
  }

  // Access check (same shape as loadQuizForViewer, but on the lesson).
  const course = lesson.section.course
  const isOwner = course.instructorId === me.id
  const isPreview = lesson.isPreview
  let isEnrolled = false
  if (!isOwner && !isPreview) {
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: me.id, courseId: course.id } },
    })
    if (!enrollment) throw new HTTPException(403, { message: 'Not enrolled' })
    isEnrolled = true
  }

  // Owners see correctIdx (for review); students don't.
  const includeAnswers = isOwner

  return c.json({
    quiz: {
      id: lesson.quiz.id,
      lessonId: lesson.id,
      title: lesson.quiz.title,
      maxAttempts: lesson.quiz.maxAttempts,
      questions: lesson.quiz.questions.map((q) => ({
        id: q.id,
        text: q.text,
        type: q.type,
        position: q.position,
        ...(includeAnswers && { correctIdx: q.correctIdx }),
        options:
          q.type === 'MCQ'
            ? q.options.map((o) => ({ id: o.id, text: o.text, position: o.position }))
            : [
                { id: `${q.id}-true`, text: 'True', position: 0 },
                { id: `${q.id}-false`, text: 'False', position: 1 },
              ],
      })),
    },
    access: isOwner ? 'owner' : isPreview ? 'preview' : 'enrolled',
    canAttempt: isOwner || isEnrolled,
  })
})

/**
 * PUT /api/quizzes/lessons/:lessonId
 *
 * Instructor authoring: replace the quiz wholesale. Deletes any existing
 * Quiz row + cascades, then writes a fresh tree. Simpler than diffing
 * questions/options and Good Enough™ for a course-author flow.
 *
 * Side effect: marks the parent Lesson as READY (it may have been
 * created as QUIZ + READY already, but we set it explicitly so the
 * curriculum sidebar flips state immediately after authoring).
 */
quizzes.put(
  '/lessons/:lessonId',
  requireRole('instructors'),
  zValidator('json', QuizUpsertSchema),
  async (c) => {
    const me = await getOrCreateDbUser(c)
    const lessonId = c.req.param('lessonId')
    const lesson = await loadOwnedLesson(lessonId, me.id)
    if (lesson.type !== 'QUIZ') {
      throw new HTTPException(400, {
        message: 'Lesson type must be QUIZ to attach a quiz',
      })
    }
    const body = c.req.valid('json')

    const result = await prisma.$transaction(async (tx) => {
      await tx.quiz.deleteMany({ where: { lessonId } })
      const quiz = await tx.quiz.create({
        data: {
          lessonId,
          title: body.title,
          maxAttempts: body.maxAttempts,
        },
      })
      for (let i = 0; i < body.questions.length; i++) {
        const q = body.questions[i]
        if (!q) continue // unreachable; satisfies noUncheckedIndexedAccess
        const created = await tx.quizQuestion.create({
          data: {
            quizId: quiz.id,
            text: q.text,
            type: q.type,
            position: i,
            correctIdx: q.correctIdx,
          },
        })
        if (q.type === 'MCQ' && q.options) {
          await tx.quizOption.createMany({
            data: q.options.map((text, idx) => ({
              questionId: created.id,
              text,
              position: idx,
            })),
          })
        }
      }
      await tx.lesson.update({
        where: { id: lessonId },
        data: { status: 'READY' },
      })
      return quiz
    })

    return c.json({ id: result.id }, 200)
  },
)

/**
 * POST /api/quizzes/:quizId/attempts
 *
 * Submit answers. Scoring happens server-side:
 *   score = correct / total * 100
 *
 * Writes QuizAttempt + QuizAnswer[] atomically. If the parent lesson
 * isn't already complete in LessonProgress and the student scored 100%,
 * it's marked complete (a hook for PR 9.5 once review/quizzes are
 * better integrated; for now we always at least set watchedSeconds to
 * mirror the video-progress flow).
 */
quizzes.post(
  '/:quizId/attempts',
  zValidator('json', AttemptSubmitSchema),
  async (c) => {
    const me = await getOrCreateDbUser(c)
    const quizId = c.req.param('quizId')
    const ctx = await loadQuizForViewer(quizId, me.id)
    if (ctx.role === 'preview') {
      throw new HTTPException(403, {
        message: 'Preview viewers cannot submit attempts',
      })
    }

    // Enforce maxAttempts (0 = unlimited). Owners get unlimited as well
    // since they're testing their own quiz.
    if (ctx.role === 'enrolled' && ctx.quiz.maxAttempts > 0) {
      const existing = await prisma.quizAttempt.count({
        where: { studentId: me.id, quizId },
      })
      if (existing >= ctx.quiz.maxAttempts) {
        throw new HTTPException(409, { message: 'Max attempts reached' })
      }
    }

    const { answers } = c.req.valid('json')

    // Fetch the questions in one shot to score in-memory; avoids N
    // round-trips inside the transaction.
    const questions = await prisma.quizQuestion.findMany({
      where: { quizId },
      select: { id: true, correctIdx: true, type: true, options: { select: { id: true } } },
    })
    if (questions.length === 0) {
      throw new HTTPException(400, { message: 'Quiz has no questions' })
    }
    const qById = new Map(questions.map((q) => [q.id, q]))

    let correct = 0
    const scoredAnswers = answers.map((a) => {
      const q = qById.get(a.questionId)
      if (!q) {
        throw new HTTPException(400, {
          message: `Unknown questionId: ${a.questionId}`,
        })
      }
      const isCorrect = q.correctIdx === a.selectedIdx
      if (isCorrect) correct += 1
      return {
        questionId: a.questionId,
        selectedIdx: a.selectedIdx,
        isCorrect,
      }
    })

    const scorePercent = Math.round((correct / questions.length) * 10000) / 100

    const attempt = await prisma.$transaction(async (tx) => {
      const created = await tx.quizAttempt.create({
        data: {
          studentId: me.id,
          quizId,
          scorePercent,
          answers: { createMany: { data: scoredAnswers } },
        },
        include: { answers: true },
      })

      // Mark the lesson complete in LessonProgress so the curriculum
      // sidebar's checkmark fills. Only do this for enrolled students.
      if (ctx.role === 'enrolled' && ctx.enrollment) {
        await tx.lessonProgress.upsert({
          where: {
            enrollmentId_lessonId: {
              enrollmentId: ctx.enrollment.id,
              lessonId: ctx.quiz.lessonId,
            },
          },
          create: {
            enrollmentId: ctx.enrollment.id,
            lessonId: ctx.quiz.lessonId,
            completed: true,
            watchedSeconds: 0,
          },
          update: { completed: true },
        })

        // Recompute enrollment.progressPercent (same shape as lessons.ts).
        const totalLessons = await tx.lesson.count({
          where: { section: { courseId: ctx.course.id } },
        })
        const completedLessons = await tx.lessonProgress.count({
          where: { enrollmentId: ctx.enrollment.id, completed: true },
        })
        const pct =
          totalLessons === 0
            ? 0
            : Math.round((completedLessons / totalLessons) * 10000) / 100
        await tx.enrollment.update({
          where: { id: ctx.enrollment.id },
          data: {
            progressPercent: pct,
            completedAt: pct >= 100 ? new Date() : null,
          },
        })
      }

      return created
    })

    return c.json(
      {
        id: attempt.id,
        scorePercent,
        correct,
        total: questions.length,
        answers: scoredAnswers,
      },
      201,
    )
  },
)

/**
 * GET /api/quizzes/:quizId/attempts/mine
 *
 * Caller's attempt history for a quiz. Useful for "best score" displays
 * and to surface remaining attempts.
 */
quizzes.get('/:quizId/attempts/mine', async (c) => {
  const me = await getOrCreateDbUser(c)
  const quizId = c.req.param('quizId')
  await loadQuizForViewer(quizId, me.id) // access check

  const rows = await prisma.quizAttempt.findMany({
    where: { studentId: me.id, quizId },
    orderBy: { submittedAt: 'desc' },
    select: {
      id: true,
      scorePercent: true,
      submittedAt: true,
    },
  })
  return c.json({ items: rows })
})

export default quizzes
