'use client';

import { ErrorView } from '@/components/ErrorView';

/** A crash of an admin page: the calm page inside the admin frame (menu stays usable). */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} surface="admin" />;
}
