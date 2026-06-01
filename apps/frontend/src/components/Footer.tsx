import Link from 'next/link';

export function Footer() {
  return (
    <footer className="border-t border-border-subtle bg-bg-subtle">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold tracking-tight">
            <span className="text-accent">LMS</span>
          </span>
          <p className="text-xs text-text-muted">
            A self-hosted online learning marketplace.
          </p>
        </div>

        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-secondary">
          <Link href="/browse" className="hover:text-text-primary">
            Browse
          </Link>
          <Link href="/instructor" className="hover:text-text-primary">
            Teach
          </Link>
          <Link href="/about" className="hover:text-text-primary">
            About
          </Link>
          <Link href="/legal/terms" className="hover:text-text-primary">
            Terms
          </Link>
          <Link href="/legal/privacy" className="hover:text-text-primary">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
