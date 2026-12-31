/** Pure part of useFormError: every non-empty message raises the attempt counter, clearing leaves it alone. */
export function nextAttempt(attempt: number, message: string | null | undefined): number {
  return message ? attempt + 1 : attempt;
}
