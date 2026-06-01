/**
 * API request / response contracts.
 * Source of truth: LMS_Backend_Schema.md §8.
 */

// ─── Shared ──────────────────────────────────────────────────

export type PaginatedResponse<T> = {
  data: T[]
  total: number
  page: number
  perPage: number
  totalPages: number
}

export type ApiError = {
  error: string
  code?: string
  status: number
}

// ─── Auth ────────────────────────────────────────────────────

export type AuthUserProfile = {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  bio: string | null
  isInstructor: boolean
  groups: string[]
}

// ─── Courses ─────────────────────────────────────────────────

export type CourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'
export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export type LessonType = 'VIDEO' | 'PDF' | 'TEXT' | 'QUIZ' | 'ASSIGNMENT'
export type LessonStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'ERROR'

export type CourseListItem = {
  id: string
  title: string
  slug: string
  thumbnailUrl: string | null
  instructorName: string
  instructorId: string
  category: string | null
  level: CourseLevel
  language: string
  priceCents: number
  isFree: boolean
  averageRating: number
  enrollmentCount: number
  isFeatured: boolean
  status: CourseStatus
  createdAt: string
}

export type LessonSummary = {
  id: string
  title: string
  position: number
  type: LessonType
  durationSeconds: number | null
  isPreview: boolean
  status: LessonStatus
  /** Only present for enrolled students. */
  completed?: boolean
  /** Only present for enrolled students. */
  watchedSeconds?: number
}

export type SectionWithLessons = {
  id: string
  title: string
  position: number
  lessons: LessonSummary[]
}

export type CourseDetail = CourseListItem & {
  description: string
  sections: SectionWithLessons[]
  /** Derived per request from the auth context. */
  isEnrolled: boolean
  reviewCount: number
}

export type CreateCourseBody = {
  title: string
  description: string
  categoryId?: string
  level?: CourseLevel
  language?: string
  priceCents?: number
  isFree?: boolean
}

export type UpdateCourseBody = Partial<CreateCourseBody> & {
  thumbnailUrl?: string
  status?: CourseStatus
}

// ─── Enrollments ─────────────────────────────────────────────

export type EnrollmentResponse = {
  id: string
  courseId: string
  course: CourseListItem
  enrolledAt: string
  completedAt: string | null
  progressPercent: number
}

export type UpdateProgressBody = {
  lessonId: string
  watchedSeconds: number
  completed: boolean
}

// ─── Payments ────────────────────────────────────────────────

export type CreatePaymentIntentBody = {
  courseId: string
  couponCode?: string
}

export type PaymentIntentResponse = {
  clientSecret: string
  amountCents: number
  discountApplied: number
}

// ─── Quizzes ─────────────────────────────────────────────────

export type QuizSubmitBody = {
  answers: { questionId: string; selectedIdx: number }[]
}

export type QuizAttemptResponse = {
  id: string
  scorePercent: number
  results: {
    questionId: string
    selectedIdx: number
    correctIdx: number
    isCorrect: boolean
  }[]
}

// ─── Reviews ─────────────────────────────────────────────────

export type CreateReviewBody = {
  courseId: string
  rating: number
  body?: string
}

export type ReviewReplyResponse = {
  id: string
  instructorId: string
  instructorName: string
  body: string
  createdAt: string
}

export type ReviewResponse = {
  id: string
  studentId: string
  studentName: string
  studentAvatar: string | null
  rating: number
  body: string | null
  createdAt: string
  replies: ReviewReplyResponse[]
}

// ─── Live Classes ────────────────────────────────────────────

export type LiveClassStatus = 'SCHEDULED' | 'LIVE' | 'ENDED'

export type CreateLiveClassBody = {
  courseId: string
  title: string
  description?: string
  scheduledAt: string
  durationMins?: number
}

export type LiveClassResponse = {
  id: string
  courseId: string
  title: string
  description: string | null
  scheduledAt: string
  durationMins: number
  status: LiveClassStatus
  recordingUrl: string | null
  attendeeCount: number
}

// ─── Instructor Dashboard ────────────────────────────────────

export type InstructorDashboardResponse = {
  totalStudents: number
  totalCourses: number
  totalRevenueCents: number
  pendingPayoutCents: number
  recentEnrollments: {
    courseId: string
    courseTitle: string
    studentName: string
    enrolledAt: string
  }[]
  courseStats: {
    courseId: string
    title: string
    enrollments: number
    revenueCents: number
    averageRating: number
  }[]
}

// ─── Admin ───────────────────────────────────────────────────

export type AdminRevenueResponse = {
  totalRevenueCents: number
  totalPlatformCutCents: number
  totalInstructorEarningsCents: number
  totalPendingPayoutsCents: number
  transactionsByDay: {
    date: string
    amountCents: number
    count: number
  }[]
}

// ─── Soketi auth ─────────────────────────────────────────────

export type SoketiAuthBody = {
  socket_id: string
  channel_name: string
}

export type SoketiAuthResponse = {
  auth: string
  channel_data?: string
}
