/**
 * PERSONA-FIXES 12.7: the keyboard's done key on the last field does what the button does, and only when the
 * button is enabled. Fields before the last one use "next" and focus the following field.
 */
export const NEXT_KEY = 'next' as const;
export const DONE_KEY = 'done' as const;

/** onSubmitEditing of the last field: submits only while the button's own disabled rule allows it. */
export function submitOnDone(canSubmit: boolean, submit: () => void | Promise<void>): () => void {
  return () => { if (canSubmit) void submit(); };
}
