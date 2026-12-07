export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

export class AuthError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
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