/**
 * Prisma client.
 *
 * Per AGENTS.md "Database Rules":
 *   - The Prisma client is instantiated once and exported from here.
 *   - Never instantiate `new PrismaClient()` outside of this file.
 *
 * The singleton lives in `@lms/db`; this file re-exports it so backend code
 * imports `from '../lib/prisma'` (matching every example in the TRD).
 */
export { prisma, Prisma } from '@lms/db'
export type {
  User,
  Course,
  CourseSection,
  Lesson,
  Quiz,
  QuizQuestion,
  QuizOption,
  QuizAttempt,
  QuizAnswer,
  Assignment,
  AssignmentSubmission,
  Enrollment,
  LessonProgress,
  StudentNote,
  Review,
  ReviewReply,
  Transaction,
  Coupon,
  InstructorPayout,
  LiveClass,
  LiveClassAttendance,
  Category,
} from '@lms/db'
