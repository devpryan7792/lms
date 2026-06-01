import Link from 'next/link';
import { cookies } from 'next/headers';
import { AUTH_COOKIE } from '@/lib/auth';

/**
 * Top navigation. Server component — reads the `lms-token` cookie to
 * decide whether to show "Log in" or the account menu. We do NOT decode
 * the token here; full profile fetch happens lazily on dashboard pages.
 */
export async function Navbar() {
  const jar = await cookies();
  const isAuthed = Boolean(jar.get(AUTH_COOKIE)?.value);

  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-bg-base/80 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link
          href="/"
          className="text-lg font-semibold tracking-tight text-text-primary"
        >
          <span className="text-accent">LMS</span>
        </Link>

        <form
          action="/browse"
          method="GET"
          className="hidden flex-1 px-6 md:flex"
          role="search"
        >
          <input
            name="q"
            type="search"
            placeholder="Search courses…"
            className="input w-full"
            aria-label="Search courses"
          />
        </form>

        <div className="flex items-center gap-2">
          <NavLink href="/browse">Browse</NavLink>
          <NavLink href="/instructor">Teach</NavLink>

          {isAuthed ? (
            <Link
              href="/dashboard"
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-text-inverse transition-colors duration-crisp ease-crisp hover:bg-accent-600"
            >
              Dashboard
            </Link>
          ) : (
            <Link
              href="/auth/login"
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-text-inverse transition-colors duration-crisp ease-crisp hover:bg-accent-600"
            >
              Log in
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}

function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="rounded-md px-3 py-1.5 text-sm text-text-secondary transition-colors duration-crisp ease-crisp hover:bg-bg-subtle hover:text-text-primary"
    >
      {children}
    </Link>
  );
}
