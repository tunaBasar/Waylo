import { checkoutErrorMessage } from '@/features/orders/api';
import { CHECKOUT_ERROR_TEXT, CHECKOUT_FALLBACK_TEXT, checkoutErrorSentence, LOCK_EXPIRED_TEXT } from '@/features/orders/checkoutErrors';
import * as fs from 'fs';
import * as path from 'path';

describe('i1: every checkout code its own sentence, unknown codes never a specific one', () => {
  it('a wrong promo code in the cart says so (it used to say a price lock ran out)', () => {
    expect(checkoutErrorMessage({ status: 422, code: 'PROMO_CODE_INVALID' }, 'cart')).toBe(CHECKOUT_ERROR_TEXT.PROMO_CODE_INVALID);
    expect(checkoutErrorMessage({ status: 422, code: 'MIN_ORDER_NOT_MET' }, 'cart')).toContain('minimum');
  });
  it('only lock codes say lock, unknown 422 and 409 with a code are neutral', () => {
    expect(checkoutErrorSentence('QUOTE_EXPIRED', 422)).toBe(LOCK_EXPIRED_TEXT);
    expect(checkoutErrorSentence('SOMETHING_NEW', 422)).toBe(CHECKOUT_FALLBACK_TEXT);
    expect(checkoutErrorSentence('SOMETHING_NEW', 409)).toBe(CHECKOUT_FALLBACK_TEXT);
    expect(checkoutErrorSentence(null, 409)).toBe('Müsaitlik kalmadı.');
    expect(checkoutErrorSentence(null, 0)).toContain('bağlanılamıyor');
  });
  it('the web keeps the same table', () => {
    const web = fs.readFileSync(path.join(__dirname, '../../frontend/src/lib/checkout-errors.ts'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '../src/features/orders/checkoutErrors.ts'), 'utf8');
    expect(web).toBe(app);
  });
});
