import {
  ITEM_CANCEL_NO_REFUND, cancelledItemPrefix, canCancelSingleItem, itemCancelLabel, itemCancelToast, itemRefundLine, payerRefundLine,
} from '@/features/orders/itemCancel';

const hotel = { id: 'h', vertical: 'HOTEL' };
const flight = { id: 'f', vertical: 'FLIGHT' };

describe('item cancel helpers', () => {
  it('labels and toasts per vertical', () => {
    expect(itemCancelLabel('HOTEL')).toBe('Bu oteli iptal et');
    expect(itemCancelLabel('CAR')).toBe('Bu aracı iptal et');
    expect(itemCancelLabel('BUS')).toBe('Bu bileti iptal et');
    expect(itemCancelToast('HOTEL')).toBe('Otel iptal edildi');
    expect(itemCancelToast('CAR')).toBe('Araç iptal edildi');
    expect(itemCancelToast('BUS')).toBe('Bilet iptal edildi');
  });

  it('refund line: amount to the card, or the no refund text', () => {
    expect(itemRefundLine(1250, '₺1.250,00')).toBe('İade: ₺1.250,00, kartınıza');
    expect(itemRefundLine(0, '₺0,00')).toBe('Bu iptalde iade yapılmaz: iptal koşulu gereği tutar işletmeye ödenir.');
    expect(itemRefundLine(null, '')).toBe(ITEM_CANCEL_NO_REFUND);
  });

  it('needs a confirmed order with more than one active item, for the owner', () => {
    const items = [hotel, flight];
    expect(canCancelSingleItem('CONFIRMED', items, hotel, true)).toBe(true);
    expect(canCancelSingleItem('CONFIRMED', [hotel], hotel, true)).toBe(false);
    expect(canCancelSingleItem('CONFIRMED', [hotel, { id: 'x', vertical: 'CAR', cancelOutcome: 'REFUND' }], hotel, true)).toBe(true);
    expect(canCancelSingleItem('CONFIRMED', [hotel, { id: 'x', vertical: 'CAR', cancelOutcome: 'REFUND' }], hotel, false)).toBe(false);
    expect(canCancelSingleItem('PENDING', items, hotel, true)).toBe(false);
    expect(canCancelSingleItem('CONFIRMED', items, hotel, false)).toBe(false);
    expect(canCancelSingleItem('CONFIRMED', items, flight, true)).toBe(false);
    expect(canCancelSingleItem('CONFIRMED', items, { ...hotel, cancelOutcome: 'REFUND' }, true)).toBe(false);
  });

  it('cancelled item prefix only inside a confirmed order', () => {
    expect(cancelledItemPrefix('CONFIRMED', 'REFUND')).toBe('İptal edildi. ');
    expect(cancelledItemPrefix('CANCELLED', 'REFUND')).toBe('');
    expect(cancelledItemPrefix('CONFIRMED', null)).toBe('');
  });

  const tl = (v: number) => `₺${v.toFixed(2).replace('.', ',')}`;

  it('12.11: a split order names every payer with his part, the viewer marked (siz)', () => {
    const payers = [{ userId: 'u1', displayName: 'Gamze Ö.', amount: 1000 }, { userId: 'u2', displayName: 'Ahmet D.', amount: 1000 }];
    expect(payerRefundLine(2000, payers, 'u1', tl)).toBe('İade: ₺2000,00. Gamze Ö. (siz) ₺1000,00, Ahmet D. ₺1000,00');
    expect(payerRefundLine(500, [{ userId: 'u2', displayName: null, amount: 500 }, { userId: 'u1', amount: 0 }], 'u1', tl))
      .toBe('İade: ₺500,00. Katılımcı ₺500,00');
  });

  it('12.11: single payer order or no refund keeps the old line', () => {
    expect(payerRefundLine(2000, [], 'u1', tl)).toBeNull();
    expect(payerRefundLine(2000, null, 'u1', tl)).toBeNull();
    expect(payerRefundLine(0, [{ userId: 'u1', amount: 10 }], 'u1', tl)).toBeNull();
  });
});
