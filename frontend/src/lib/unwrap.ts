/**
 * pricing-service answers without the {success, data} envelope (its controllers return the bare body), the other
 * services wrap. Callers must accept both shapes. Pure and import-free so node tests can load it.
 */
export function unwrapBody<T>(res: unknown): T {
  if (res !== null && typeof res === 'object' && !Array.isArray(res)) {
    const r = res as Record<string, unknown>;
    if ('success' in r && 'data' in r) return r.data as T;
  }
  return res as T;
}
