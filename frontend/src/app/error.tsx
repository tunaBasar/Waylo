'use client';

import { ErrorView } from '@/components/ErrorView';

/** A crash of a page outside the three surfaces (login, register, a crashed surface layout): the calm page. */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="min-h-screen bg-surface px-4"><ErrorView error={error} reset={reset} surface="customer" /></div>;
}
