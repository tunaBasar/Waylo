export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

export class AuthError extends Error {
  code?: string;
  /** D72: seconds until a new code may be requested (429 CODE_RESEND_TOO_SOON). */
  retryAfterSeconds?: number;
  constructor(message: string, code?: string, retryAfterSeconds?: number) {
    super(message);
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const CODE_RESEND_TOO_SOON = 'CODE_RESEND_TOO_SOON';

/** D72: a new code can be asked for after this many seconds. */
export const RESEND_COOLDOWN_SECONDS = 60;

/** Seconds to wait before "Kodu tekrar gönder" works again, from a resend error; null when it is not a cooldown. */
export function cooldownSeconds(err: unknown): number | null {
  if (!(err instanceof AuthError) || err.code !== CODE_RESEND_TOO_SOON) return null;
  const s = err.retryAfterSeconds;
  return typeof s === 'number' && Number.isFinite(s) && s > 0 ? Math.ceil(s) : RESEND_COOLDOWN_SECONDS;
}

/** D72: keeps the digits of what was typed or pasted, at most 6 ("123 456" from the e-mail pastes as 123456). */
export function normalizeCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

/** D72: puts typed or pasted text into the 6 boxes starting at index; returns the new boxes and the next focus. */
export function fillCodeBoxes(boxes: string[], index: number, input: string): { boxes: string[]; focus: number } {
  const digits = input.replace(/\D/g, '');
  const next = boxes.slice(0, 6);
  while (next.length < 6) next.push('');
  if (digits.length === 0) {
    next[index] = '';
    return { boxes: next, focus: index };
  }
  // A full 6-digit paste always fills from the first box.
  const start = digits.length >= 6 ? 0 : index;
  let i = start;
  for (const d of digits) {
    if (i > 5) break;
    next[i++] = d;
  }
  return { boxes: next, focus: Math.min(i, 5) };
}

/** D72: the code screen after sign-up or an unverified login. */
export function verifyPath(email: string, next?: string | null): string {
  const target = safeNextParam(next);
  return `/verify?email=${encodeURIComponent(email)}${target ? `&next=${encodeURIComponent(target)}` : ''}`;
}

export function isEmailNotVerified(err: unknown): boolean {
  return err instanceof AuthError && err.code === EMAIL_NOT_VERIFIED;
}

const safeNextParam = (next?: string | null) =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : null;

export function verifyEmailSentPath(email: string, next?: string | null): string {
  const target = safeNextParam(next);
  return `/verify-email-sent?email=${encodeURIComponent(email)}${target ? `&next=${encodeURIComponent(target)}` : ''}`;
}

export function verifiedLoginPath(next?: string | null): string {
  const target = safeNextParam(next);
  return `/login?message=${encodeURIComponent('E-posta adresiniz doğrulandı. Şimdi giriş yapabilirsiniz.')}${target ? `&next=${encodeURIComponent(target)}` : ''}`;
}