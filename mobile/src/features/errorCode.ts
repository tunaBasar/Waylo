/**
 * Twin of errorCode in frontend/src/lib/error-page.ts: the short code a customer can tell the support. Pure and import-free.
 */

/** "W-3F9A2C1B": the server digest when there is one, else a hash of the message and the path. */
export function errorCode(error: { digest?: string; message?: string } | null | undefined, path = ''): string {
  const src = error?.digest || `${error?.message ?? ''}|${path}`;
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `W-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}
