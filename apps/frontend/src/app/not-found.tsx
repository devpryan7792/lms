import Link from 'next/link';
import { Button } from '@/components/Button';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-6 px-6 py-24">
      <span className="font-mono text-sm text-text-muted">404</span>
      <h1 className="text-4xl font-semibold tracking-tight">
        That page hasn&apos;t been built yet.
      </h1>
      <p className="text-text-secondary">
        The route exists in the plan but isn&apos;t live yet. Check the build
        order on the homepage.
      </p>
      <Link href="/">
        <Button>Back home</Button>
      </Link>
    </div>
  );
}
