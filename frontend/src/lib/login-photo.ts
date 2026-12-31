import { creditText } from './hotel-media';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/**
 * The single background photo of the login, register and account pages. Author and licence come from
 * scripts/demo-media/hotels/manifest.json (CC0 1.0, Wikimedia Commons), the file is a copy of that photo.
 */
export const loginPhotoAlt = (t: TFn = trT) => t('Kapadokya üzerinde süzülen sıcak hava balonları');
export const LOGIN_PHOTO = {
  src: '/images/login-bg.jpg',
  alt: loginPhotoAlt(),
  credit: 'Feridun F. Alkaya · CC0 1.0 · Wikimedia Commons',
} as const;

export function loginPhotoCaption(t: TFn = trT): string {
  return creditText(LOGIN_PHOTO.credit, t) ?? '';
}
