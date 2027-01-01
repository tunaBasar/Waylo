'use client';

import { ErrorView } from '@/components/ErrorView';

/** A crash of a partner page: the calm page inside the partner frame (menu stays usable). */
export default function PartnerError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} surface="partner" />;
}
