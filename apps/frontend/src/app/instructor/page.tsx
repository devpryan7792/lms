/**
 * /instructor — instructor landing. Protected by src/middleware.ts at the
 * subtree level; this page itself just explains what's coming.
 *
 * Full instructor dashboard (earnings, courses, payouts) lands in PR 13.
 */
export default function InstructorPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Instructor</h1>
      <p className="mt-3 text-text-secondary">
        Course CRUD lands in PR 4. Earnings + payouts in PR 13.
      </p>
    </div>
  );
}
