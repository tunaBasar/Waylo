import {
  failedText, hostedErrorText, isBillingRequired, leftEarly, missingBillingFields, normalizeGsm, resultKind, resultText, snapshotOf, statusPath, validateBilling,
} from '@/features/orders/hosted';

describe('hosted payment helpers', () => {
  it('result state comes from the intent status', () => {
    expect(resultKind({ intentStatus: 'AUTHORIZED' })).toBe('success');
    expect(resultKind({ intentStatus: 'REQUIRES_PAYMENT', orderStatus: 'CONFIRMED' })).toBe('success');
    expect(resultKind({ intentStatus: 'PROCESSING' })).toBe('processing');
    expect(resultKind({ intentStatus: 'FAILED', failureCode: 'CARD_DECLINED' })).toBe('failed');
    expect(resultKind({ intentStatus: 'FAILED', failureCode: 'ORDER_EXPIRED_REFUNDED' })).toBe('expired');
    expect(resultKind({ intentStatus: 'REQUIRES_PAYMENT' })).toBe('pending');
  });

  it('result texts follow the contract', () => {
    expect(resultText('success')).toBe('Ödemeniz alındı');
    expect(resultText('processing')).toBe('Ödemeniz kontrol ediliyor. Sonucu birkaç dakika içinde burada ve e-postanızda görürsünüz.');
    expect(resultText('failed', 'Kartınız reddedildi.')).toBe('Ödeme tamamlanamadı: Kartınız reddedildi. Tekrar deneyebilirsiniz.');
    expect(failedText(null)).toBe('Ödeme tamamlanamadı. Tekrar deneyebilirsiniz.');
    expect(resultText('expired')).toContain('Rezervasyon süresi dolduğu için ödeme iptal edildi.');
  });

  it('error texts', () => {
    expect(hostedErrorText({ code: 'BILLING_INFO_REQUIRED' })).toBe('Ödeme için fatura bilgileriniz gerekiyor.');
    expect(hostedErrorText({ code: 'PROVIDER_UNAVAILABLE' })).toBe('Ödeme sağlayıcısına şu an ulaşılamıyor, birkaç dakika sonra tekrar deneyin.');
    expect(hostedErrorText({ code: 'X', message: 'Kart limiti yetersiz' })).toBe('Kart limiti yetersiz');
  });

  it('billing: missing fields and validation', () => {
    const err = { status: 422, code: 'BILLING_INFO_REQUIRED', details: { missing: ['phone', 'city'] } };
    expect(isBillingRequired(err)).toBe(true);
    expect(missingBillingFields(err)).toEqual(['phone', 'city']);
    expect(missingBillingFields({ details: null })).toEqual(['phone', 'address', 'city']);
    expect(normalizeGsm('0532 111 22 33')).toBe('+905321112233');
    expect(normalizeGsm('0212 111 22 33')).toBeNull();
    expect(Object.keys(validateBilling({ phone: '1', address: 'a', city: '' }).errors).sort()).toEqual(['address', 'city', 'phone']);
    expect(validateBilling({ phone: '5321112233', address: ' Atatürk Cad. No 1 ', city: ' İstanbul ' }).values)
      .toEqual({ phone: '+905321112233', address: 'Atatürk Cad. No 1', city: 'İstanbul' });
  });

  it('only a cancelled or dismissed window counts as leaving early', () => {
    expect(leftEarly('cancel')).toBe(true);
    expect(leftEarly('dismiss')).toBe(true);
    expect(leftEarly('success')).toBe(false);
  });

  it('status request: the return intent wins, else the order payment', () => {
    const id = '3f2c9a1e-5b7d-4c11-9a52-0d6f1c2b7e90';
    expect(statusPath(id, null)).toBe(`/api/payments/intents/${id}`);
    expect(statusPath(null, id)).toBe(`/api/payments/orders/${id}`);
    expect(statusPath('../x', null)).toBeNull();
    expect(snapshotOf({ intent: { status: 'FAILED', failureMessage: 'Kart reddedildi' } }).failureMessage).toBe('Kart reddedildi');
    expect(snapshotOf({ id: 'i1', status: 'AUTHORIZED' }).intentStatus).toBe('AUTHORIZED');
  });
});
