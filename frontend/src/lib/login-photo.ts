import { creditText } from './hotel-media';

/**
 * The single background photo of the login, register and account pages. Author and licence come from
 * scripts/demo-media/hotels/manifest.json (CC0 1.0, Wikimedia Commons), the file is a copy of that photo.
 */
export const LOGIN_PHOTO = {
  src: '/images/login-bg.jpg',
  alt: 'Kapadokya üzerinde süzülen sıcak hava balonları',
  credit: 'Feridun F. Alkaya · CC0 1.0 · Wikimedia Commons',
} as const;

export function loginPhotoCaption(): string {
  return creditText(LOGIN_PHOTO.credit) ?? '';
}
