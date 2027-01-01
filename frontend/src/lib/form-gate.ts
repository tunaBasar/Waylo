/**
 * s3-otobus-firmasi-3 (1): the first missing or wrong field of a partner form, for Button `blocked` instead of a silent
 * disabled button. Each check: [ok, message, element id to focus]. null when everything is fine.
 */
export type GateCheck = readonly [ok: unknown, message: string, field?: string];

export function firstProblem(checks: readonly GateCheck[]): { message: string; field?: string } | null {
  for (const [ok, message, field] of checks) if (!ok) return field ? { message, field } : { message };
  return null;
}
