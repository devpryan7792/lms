/**
 * /api/enrollments — student-side enrollment lookups + free-course enroll.
 *
 * Free vs paid:
 *   - FREE  courses enroll synchronously through POST /api/enrollments
 *   - PAID  courses go through POST /api/payments/intent → Stripe
 *           Elements → webhook → Temporal enrollmentWorkflow, which
 *           writes the Enrollment row server-side. This route 402s on
 *           paid course self-enrollment so the UI funnels through the
 *           paid checkout instead.
 *
 * All routes are gated by authMiddleware at the mount point in
 * apps/backend/src/index.ts.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'

import { prisma } from '../lib/prisma.js'
import { getOrCreateDbUser } from '../lib/dbUser.js'

const enrollments = new Hono()

const EnrollSchema = z.object({
  courseId: z.string().cuid(),
})

// GET /api/enrollments/mine
// Returns all of the caller's enrollments with the course meta the
// dashboard needs to render a "Continue learning" list.
enrollments.get('/mine', async (c) => {
  const me = await getOrCreateDbUser(c)
  const rows = await prisma.enrollment.findMany({
    where: { studentId: me.id },
    orderBy: { enrolledAt: 'desc' },
    include: {
      course: {
        select: {
          id: true,
          slug: true,
          title: true,
          thumbnailUrl: true,
          level: true,
          language: true,
          status: true,
        },
      },
    },
  })
  return c.json({
    items: rows.map((r) => ({
      id: r.id,
      enrolledAt: r.enrolledAt.toISOString(),
      progressPercent: r.progressPercent,
      completedAt: r.completedAt?.toISOString() ?? null,
      course: r.course,
    })),
  })
})

// GET /api/enrollments/course/:idOrSlug
// "Am I enrolled in this course?" — used by:
//   - the public course page (Enroll vs Resume CTA)
//   - /checkout/:slug/success (poll until the workflow finishes)
enrollments.get('/course/:idOrSlug', async (c) => {
  const me = await getOrCreateDbUser(c)
  const idOrSlug = c.req.param('idOrSlug')
  const course = await prisma.course.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    select: { id: true },
  })
  if (!course) return c.json({ enrolled: false, enrollmentId: null })

  const row = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId: me.id, courseId: course.id } },
  })
  return c.json({ enrolled: Boolean(row), enrollmentId: row?.id ?? null })
})

// POST /api/enrollments  { courseId }
// FREE courses only. Returns the existing enrollment if the user is
// already enrolled (idempotent). PAID courses respond 402 — those
// flow through /api/payments/intent → Stripe → webhook → Temporal.
enrollments.post('/', zValidator('json', EnrollSchema), async (c) => {
  const me = await getOrCreateDbUser(c)
  const { courseId } = c.req.valid('json')
  const course = await prisma.course.findUnique({ where: { id: courseId } })
  if (!course) throw new HTTPException(404, { message: 'Course not found' })
  if (course.status !== 'PUBLISHED') {
    throw new HTTPException(400, { message: 'Course is not published' })
  }
  if (!course.isFree) {
    throw new HTTPException(402, {
      message: 'Paid course — POST /api/payments/intent and use Stripe Elements',
    })
  }

  const existing = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId: me.id, courseId } },
  })
  if (existing) {
    return c.json({ id: existing.id, alreadyEnrolled: true })
  }

  const created = await prisma.$transaction(async (tx) => {
    const enrollment = await tx.enrollment.create({
      data: { studentId: me.id, courseId },
    })
    await tx.course.update({
      where: { id: courseId },
      data: { enrollmentCount: { increment: 1 } },
    })
    return enrollment
  })

  return c.json({ id: created.id, alreadyEnrolled: false }, 201)
})

export default enrollments
