'use client';

import { ErrorView } from '@/components/ErrorView';

/** A crash of a customer page: the calm page inside the customer frame (header and bottom bar stay). */
export default function CustomerError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} surface="customer" />;
}
