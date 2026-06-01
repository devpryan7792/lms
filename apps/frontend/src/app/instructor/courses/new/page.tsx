import { NewCourseForm } from './NewCourseForm';

export default function NewCoursePage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">New course</h1>
      <p className="mt-2 text-sm text-text-secondary">
        Create a draft. You can add sections, lessons, and a thumbnail before
        publishing.
      </p>
      <div className="mt-8">
        <NewCourseForm />
      </div>
    </div>
  );
}
