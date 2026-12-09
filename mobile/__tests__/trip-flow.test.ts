import type { CartItem, Quote } from '@/api';
import { addedToast, addHotelOnce, afterTransportAdd, busLegInCart, hotelCartItem, outboundSummary, quoteInCart, stayBarAction, stayFromQuote, stepStates, stepsA11yText } from '@/features/plan/flow';
import { hotelInCart } from '@/features/plan/plan';

const quote: Quote = {
  quoteId: 'q1', hotelId: 'h1', roomTypeName: 'Deniz manzaralı', ratePlanName: 'Kahvaltı dahil', mealPlan: 'BB',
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
  it('writes the plan stay from the offer', () => {
    const hotel = { id: 'h1', name: 'Otel Ege', city: 'İzmir' };
    expect(stayFromQuote(quote, hotel)).toEqual({ hotel, checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 2 });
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
