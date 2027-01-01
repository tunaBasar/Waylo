import type { CartItem, Quote } from '@/api';
import { addedToast, addHotelOnce, afterTransportAdd, busLegInCart, hotelCartItem, outboundSummary, quoteInCart, stayBarAction, stayFromQuote, stepStates, stepsA11yText, swappedToast, updatedToast } from '@/features/plan/flow';
import { hotelInCart } from '@/features/plan/plan';
import { translate } from '@/i18n/i18n';
import en from '@/locales/en.json';

const quote: Quote = {
  quoteId: 'q1', hotelId: 'h1', roomTypeId: 'rt1', ratePlanId: 'rp1', roomTypeName: 'Deniz manzaralı', ratePlanName: 'Kahvaltı dahil', mealPlan: 'BB',
  cancellationPolicy: 'FREE', freeCancellationDaysBefore: 3, checkIn: '2026-12-20', checkOut: '2026-12-23', nights: 3,
  rooms: 1, adults: 2, currency: 'TRY', totalAmount: 9000, expiresAt: '2026-12-09T12:00:00Z', expired: false,
};

describe('trip flow steps', () => {
  it('marks earlier steps done', () => {
    expect(stepStates('CAR').map((s) => s.state)).toEqual(['done', 'done', 'current', 'todo']);
    expect(stepStates('HOTEL').map((s) => s.label)).toEqual(['Otel', 'Ulaşım', 'Araç', 'Sepet']);
  });
  it('reads the step for screen readers', () => {
    expect(stepsA11yText('TRANSPORT')).toBe('Adım 2 / 4: Ulaşım. Tamamlanan: Otel.');
    expect(stepsA11yText('HOTEL')).toBe('Adım 1 / 4: Otel.');
    // the English app gets English steps (PlanSteps passes its t, sweep 01.01.2027)
    const tEn = (text: string, values?: Readonly<Record<string, string | number>>) => translate(en, 'en', text, values);
    expect(stepsA11yText('HOTEL', tEn)).toBe('Step 1 of 4: Hotel.');
    expect(stepStates('CAR').map((st) => tEn(st.label))).toEqual(['Hotel', 'Transport', 'Car', 'Cart']);
  });
});

describe('hotel offer to cart', () => {
  it('builds an item hotelInCart recognises', () => {
    const item = { id: 'x', ...hotelCartItem(quote, 'Otel Ege') } as CartItem;
    expect(hotelInCart([item], quote)).toBe(true);
    expect(item.label).toBe('Otel Ege · Deniz manzaralı');
    expect(item.detail).toBe('20.12.2026 - 23.12.2026 · 3 gece');
    expect(item.request).toEqual({ quoteId: 'q1' });
  });
  it('adds once, never duplicates', () => {
    const items: CartItem[] = [];
    const add = jest.fn((i: Omit<CartItem, 'id'>) => { items.push({ id: String(items.length), ...i } as CartItem); return true; });
    expect(addHotelOnce(items, quote, 'Otel Ege', add)).toEqual({ ok: true, added: true });
    expect(quoteInCart(items, quote)).toBe(true);
    expect(addHotelOnce(items, quote, 'Otel Ege', add)).toEqual({ ok: true, added: false });
    expect(add).toHaveBeenCalledTimes(1);
  });
  it('reports a full cart', () => {
    expect(addHotelOnce([], quote, 'Otel Ege', () => false)).toEqual({ ok: false, added: false });
  });
  it('replaces an older offer for the same hotel stay in place, keeps the same offer', () => {
    const old = { ...hotelCartItem({ ...quote, quoteId: 'old' }, 'Otel Ege'), id: 'a' } as CartItem;
    const other = { id: 'b', vertical: 'CAR', label: 'Araç', request: {} } as unknown as CartItem;
    const add = jest.fn(() => true);
    const replace = jest.fn();
    expect(addHotelOnce([old, other], quote, 'Otel Ege', add, replace)).toEqual({ ok: true, added: false, replaced: true });
    expect(replace).toHaveBeenCalledWith('a', hotelCartItem(quote, 'Otel Ege'));
    expect(add).not.toHaveBeenCalled();
    const fresh = { ...hotelCartItem(quote, 'Otel Ege'), id: 'a' } as CartItem;
    replace.mockClear();
    expect(addHotelOnce([fresh], quote, 'Otel Ege', add, replace)).toEqual({ ok: true, added: false });
    expect(replace).not.toHaveBeenCalled();
    expect(updatedToast('Otel Ege')).toBe('Otel Ege sepette güncellendi');
  });
  it('swaps another hotel with the same dates for the new one (one stay per trip)', () => {
    const old = { ...hotelCartItem({ ...quote, quoteId: 'old' }, 'Otel Marmara'), id: 'a' } as CartItem;
    const add = jest.fn(() => true);
    const replace = jest.fn();
    expect(addHotelOnce([old], quote, 'Otel Ege', add, replace)).toEqual({ ok: true, added: false, replaced: true, removedHotel: 'Otel Marmara' });
    expect(replace).toHaveBeenCalledWith('a', hotelCartItem(quote, 'Otel Ege'));
    expect(add).not.toHaveBeenCalled();
    expect(swappedToast('Otel Ege', 'Otel Marmara')).toBe('Otel Ege sepete eklendi, Otel Marmara çıkarıldı');
    const otherDates = { ...hotelCartItem({ ...quote, quoteId: 'x', checkIn: '2027-01-02', checkOut: '2027-01-04' }, 'Otel Marmara'), id: 'c' } as CartItem;
    expect(addHotelOnce([otherDates], quote, 'Otel Ege', add, replace)).toEqual({ ok: true, added: true });
  });
  it('writes the plan stay from the offer', () => {
    const hotel = { id: 'h1', name: 'Otel Ege', city: 'İzmir' };
    expect(stayFromQuote({ checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 2 }, hotel)).toEqual({ hotel, checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 2 });
    // persona y9: the child of the offer travels on to flights and bus (6 seated, 1 on the lap)
    expect(stayFromQuote({ checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 2, childrenAges: [6, 1] }, hotel)).toMatchObject({ adults: 2, childAges: [6], infantAges: [1] });
  });
});

describe('after add', () => {
  it('collapses the outbound and names the bar action', () => {
    expect(outboundSummary('Sepette: WD201 06:30 Ekonomi, 2 yolcu', true)).toBe('Gidiş: WD201 06:30 Ekonomi, 2 yolcu');
    expect(outboundSummary('Sepette: WD201', false)).toBeNull();
    expect(outboundSummary(null, true)).toBeNull();
    expect(stayBarAction(false)).toBe('Bu tarihleri seçin');
    expect(stayBarAction(true)).toBe('Odaları göster');
    const bus = { id: 'b', vertical: 'BUS', label: 'Kamil Koç · Ankara - İzmir', detail: '16.12.2026 09:00 - 15:30 · koltuk 3', amount: 1, currency: 'TRY', request: {} } as CartItem;
    expect(busLegInCart([bus], 'Ankara', 'İzmir')).toBe('Ankara - İzmir · 16.12.2026 09:00 - 15:30 · koltuk 3');
    expect(busLegInCart([bus], 'İzmir', 'Ankara')).toBeNull();
  });
  it('texts and routes', () => {
    expect(addedToast('Fiat Egea ve benzeri')).toBe('Fiat Egea ve benzeri sepete eklendi');
    expect(afterTransportAdd(false, 'OUT')).toEqual({ route: '/cart', nextLeg: null });
    expect(afterTransportAdd(true, undefined)).toEqual({ route: '/plan/transport', nextLeg: 'RETURN' });
    expect(afterTransportAdd(true, 'OUT')).toEqual({ route: '/plan/transport', nextLeg: 'RETURN' });
    expect(afterTransportAdd(true, 'RETURN')).toEqual({ route: '/plan/car', nextLeg: null });
  });
});
