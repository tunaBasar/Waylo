import { trText, type TFn } from '@/i18n/tr';

/**
 * D72 e-mail codes and D73 remember me on mobile. Pure helpers so jest can check them without React Native.
 * Mobile sessions live in SecureStore and are always remembered (30-day refresh family).
 */
export const MOBILE_REMEMBER_ME = true;

export const RESEND_COOLDOWN_SECONDS = 60;
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';
export const CODE_RESEND_TOO_SOON = 'CODE_RESEND_TOO_SOON';

export function loginBody(email: string, password: string) {
  return { email, password, rememberMe: MOBILE_REMEMBER_ME };
}

export function verifyEmailBody(email: string, code: string) {
  return { email, code: normalizeCode(code), rememberMe: MOBILE_REMEMBER_ME };
}

export function resetPasswordBody(email: string, code: string, newPassword: string) {
  return { email, code: normalizeCode(code), newPassword };
}

/** Digits only, at most 6 ("123 456" from the e-mail pastes as 123456). */
export function normalizeCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export function isCompleteCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

/** Code screen after sign-up or an unverified login. */
export function verifyHref(email: string): string {
  return `/verify?email=${encodeURIComponent(email)}`;
}

/** Code + new password screen after "Şifremi unuttum". */
export function resetHref(email: string): string {
  return `/reset-password?email=${encodeURIComponent(email)}`;
}

export function resendLabel(secondsLeft: number, t: TFn = trText): string {
  return secondsLeft > 0 ? t('Kodu tekrar gönder ({secondsLeft} sn)', { secondsLeft }) : t('Kodu tekrar gönder');
}
