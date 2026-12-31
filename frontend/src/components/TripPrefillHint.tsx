'use client';

import { TRIP_CLEAR_LABEL, TRIP_CLEAR_TEXT, TRIP_HINT_TEXT } from '@/lib/trip-context';
import { useT } from '@/lib/i18n-context';

/** Muted line above the search button when an untouched form was filled from the trip context (contract 4). */
export function TripPrefillHint({ onClear, className = '' }: { onClear: () => void; className?: string }) {
  const { t } = useT();
  return (
    <p className={`flex flex-wrap items-center gap-x-2 text-xs text-on-surface-variant ${className}`} data-testid="trip-prefill-hint" role="status">
      <span>{t(TRIP_HINT_TEXT)}</span>
      <button type="button" onClick={onClear} aria-label={t(TRIP_CLEAR_LABEL)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {t(TRIP_CLEAR_TEXT)}
      </button>
    </p>
  );
}
