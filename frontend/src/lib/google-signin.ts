/**
 * Google sign-in switches (GOOGLE-SIGNIN-CONTRACT.md section 2). Pure and import-free so node tests can load it.
 * The OAuth client id is public (it is in every Google page source); with no id nothing is shown.
 */
type TFn = (text: string, values?: Record<string, string | number>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

// Turkish source texts; screens pass them through their t().
export const googleFailedMessage = (t: TFn = trT) => t('Google ile giriş yapılamadı. Lütfen tekrar deneyin.');
export const googleButtonText = (t: TFn = trT) => t('Google ile devam et');
export const GOOGLE_FAILED_MESSAGE = googleFailedMessage();
export const GOOGLE_BUTTON_TEXT = googleButtonText();

/** The configured client id, or '' when the feature is off. */
export function googleClientId(raw: string | undefined | null): string {
  return (raw ?? '').trim();
}

/** The button (and the Google script) exist only with a client id. */
export function googleButtonVisible(raw: string | undefined | null): boolean {
  return googleClientId(raw) !== '';
}

export const googleLinkTitle = (t: TFn = trT) => t('Google hesabınızı bağlayın');
export const googleLinkDone = (t: TFn = trT) => t('Google hesabı bağlandı.');
export const GOOGLE_LINK_TITLE = googleLinkTitle();
export const GOOGLE_LINK_DONE = googleLinkDone();

export type GoogleLinkStatus = { enabled: boolean; linked: boolean; hasPassword: boolean };

/** Settings (GOOGLE-SIGNIN-CONTRACT.md 1.5): "Google hesabını bağla" while the feature is on and nothing is linked. */
export function googleLinkVisible(status: GoogleLinkStatus | null | undefined): boolean {
  return !!status && status.enabled && !status.linked;
}

/** "Google bağlantısını kaldır" only while the feature is on and Google is linked. */
export function googleUnlinkVisible(status: GoogleLinkStatus | null | undefined): boolean {
  return !!status && status.enabled && status.linked;
}
