/**
 * Error pages (app/error.tsx, app/(customer)/error.tsx, partner, admin, global-error.tsx): the short code a customer can
 * tell the support, and whether the page is one where a payment or an order may have been running (then the page must not
 * promise that nothing happened). Pure and import-free.
 */

/** "W-3F9A2C1B": the server digest when Next gives one, else a hash of the message and the path. */
export function errorCode(error: { digest?: string; message?: string } | null | undefined, path = ''): string {
  const src = error?.digest || `${error?.message ?? ''}|${path}`;
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `W-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/** Pages where a purchase, booking or payment can be in progress. */
const MONEY_PATHS = [/^\/cart\b/, /^\/orders\b/, /^\/quotes\//, /^\/flights\/offer\b/, /^\/bus\b/, /^\/vehicles\b/, /^\/turlar\/[^/]+/,
  /^\/plan\//, /^\/odeme\b/, /^\/split-invitations\b/, /^\/rentals\b/];

export function mayHaveRunningPayment(path: string): boolean {
  return MONEY_PATHS.some(r => r.test(path));
}
