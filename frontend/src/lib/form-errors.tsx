'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { nextAttempt } from './form-attempt';

/** Error text of a form plus an attempt counter: a second failed submit with the same text still re-announces and refocuses. */
export function useFormError(initial = '') {
  const [error, setErr] = useState(initial);
  const [attempt, setAttempt] = useState(0);
  const setError = useCallback((message: string | null) => {
    setErr(message ?? '');
    setAttempt(a => nextAttempt(a, message));
  }, []);
  return { error, attempt, setError };
}

/** Props that tie a field to its error text: aria-invalid plus aria-describedby (only while there is an error). */
export function fieldErrorProps(errorId: string, message: string | null | undefined): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  return message ? { 'aria-invalid': true, 'aria-describedby': errorId } : {};
}

/** Moves the focus to the first field marked aria-invalid inside root. Returns whether there was one. */
export function focusFirstInvalid(root: ParentNode | null | undefined): boolean {
  const el = root?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled), button[data-invalid="true"]:not(:disabled)');
  if (!el) return false;
  el.focus();
  return true;
}

/**
 * The one error line of a form (PERSONA-FIXES-CONTRACT 3.5): role="alert" so the screen reader announces it, and when it
 * appears the focus moves to the first field marked aria-invalid in the enclosing form (or section), else to the message.
 * Give the wrong fields `aria-invalid` and `aria-describedby` (see fieldErrorProps).
 */
export function FormError({ message, attempt = 0, id, className = 'text-sm text-error', scope, icon, children }: {
  /** From useFormError: changes on every failed submit, even with the same text. */
  attempt?: number;
  /** Extra content after the message (a link to fix it). */
  children?: React.ReactNode;
  /** Material symbol drawn before the text (login and register show "error"). */
  icon?: string;
  message: string | null | undefined;
  id?: string;
  className?: string;
  /** Element to look in for the first invalid field; default the enclosing form. */
  scope?: React.RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!message) return;
    const root = scope?.current ?? ref.current?.closest('form') ?? ref.current?.parentElement;
    if (!focusFirstInvalid(root)) ref.current?.focus();
  }, [message, attempt, scope]);
  if (!message) return null;
  return (
    <p key={attempt} ref={ref} id={id} role="alert" tabIndex={-1} className={`${className} outline-none`}>
      {icon && <span aria-hidden="true" className="material-symbols-outlined text-base">{icon}</span>}
      {icon ? <span>{message}</span> : message}
      {children}
    </p>
  );
}
