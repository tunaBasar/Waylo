import { LIVE_ASSERTIVE_ID, LIVE_POLITE_ID } from '@/lib/live-ids';

/** i5: the one live region of the site (see lib/a11y announce). Rendered once in the root layout. */
export function LiveRegion() {
  return (
    <>
      <div id={LIVE_POLITE_ID} role="status" aria-live="polite" aria-atomic="true" className="sr-only" />
      <div id={LIVE_ASSERTIVE_ID} role="alert" aria-live="assertive" aria-atomic="true" className="sr-only" />
    </>
  );
}
