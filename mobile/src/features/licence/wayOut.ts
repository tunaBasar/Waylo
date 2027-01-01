/**
 * Persona i2: a car in the cart without a usable driving licence ended in 422 and a message. The cart now offers the two
 * ways out: upload the licence (the licence page then leads back to the cart) or go on without the car (after asking).
 * Twin of frontend/src/lib/licence-way-out.ts. Pure, unit tested.
 */
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;
export const LICENCE_FROM_CART_PATH = '/licence?from=cart';
export const UPLOAD_LICENCE_TEXT = t('Ehliyetinizi şimdi yükleyin');
export const DROP_CAR_TEXT = t('Aracı çıkarıp kalanını satın al');
export const DROP_CAR_CONFIRM = t('Araç sepetten çıkarılır, diğer ürünler satın alınır. Devam edilsin mi?');
export const BACK_TO_CART_TEXT = t('Sepete dönün');

/** Both ways out apply only to a licence refusal; going on without the car needs something else in the cart. */
export function licenceWayOut(code: string | null | undefined, items: readonly { vertical: string }[]): { upload: boolean; dropCar: boolean } {
  const licence = !!code && code.startsWith('DRIVER_LICENCE_');
  const car = items.some(i => i.vertical === 'CAR');
  return { upload: licence && car, dropCar: licence && car && items.some(i => i.vertical !== 'CAR') };
}

/** The licence page was opened from the cart ("?sonra=sepet" on the web, "from=cart" in the app). */
export const cameFromCart = (v: string | string[] | null | undefined): boolean => (Array.isArray(v) ? v[0] : v) === 'sepet' || (Array.isArray(v) ? v[0] : v) === 'cart';
