import en from '../src/locales/en.json';
import { translate, type Dictionary } from '@/i18n/i18n';
import { joinSentences } from '@/features/cart/display';
import { CHILD_FARE_HINT, fareBreakdownLines, partyCounts, partyFareTotal, showChildFareHint } from '@/features/flights/childFare';
import { offerGroupTotal, withServiceFee } from '@/features/flights/passengers';
import { groupA11yText } from '@/features/flights/group';
import { applyFilters, DEFAULT_FILTERS, flightRow } from '@/features/results/filters';
import type { FlightOffer } from '@/api';

// FLIGHT-CHILDREN-CONTRACT 8 (D124): twin of frontend/test/flight-child-fare.test.mjs.
const t = (s: string, v?: Record<string, string | number>) => translate(en as unknown as Dictionary, 'en', s, v);
const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');
const trMoney = (v: number) => nbsp(new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol' }).format(v));
const enMoney = (v: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol' }).format(v);
const offer = { totalAmount: 1699, childFare: 1274.25, currency: 'TRY', adults: 2, children: 1, infants: 1, groupTotal: 4672.25 };
const party = { adults: 2, children: 1, infants: 1 };

describe('child fare breakdown lines', () => {
  it('one line per group without a fee', () => {
    expect(fareBreakdownLines(offer, party, 0, offer.groupTotal, trMoney)).toEqual(['2 yetişkin: kişi başı ₺1.699,00', '1 çocuk: ₺1.274,25', '1 bebek: kucakta ücretsiz']);
  });
  it('carries the service fee and adds up to the shown total to the kuruş', () => {
    const shown = withServiceFee(offer.groupTotal, 49.9, 3);
    expect(shown).toBe(4821.95);
    expect(fareBreakdownLines(offer, party, 49.9, shown, trMoney)).toEqual(['2 yetişkin: kişi başı ₺1.748,90', '1 çocuk: ₺1.324,15', '1 bebek: kucakta ücretsiz']);
  });
  it('is null without childFare, for adults only, or when the parts would not add up', () => {
    expect(fareBreakdownLines({ ...offer, childFare: null }, party, 0, offer.groupTotal, trMoney)).toBeNull();
    expect(fareBreakdownLines({ ...offer, childFare: undefined }, party, 0, offer.groupTotal, trMoney)).toBeNull();
    expect(fareBreakdownLines(offer, { adults: 2, children: 0, infants: 0 }, 0, 3398, trMoney)).toBeNull();
    expect(fareBreakdownLines(offer, party, 0, offer.groupTotal + 0.01, trMoney)).toBeNull();
  });
  it('infants only', () => {
    expect(fareBreakdownLines({ ...offer, children: 0, groupTotal: 3398 }, { adults: 2, children: 0, infants: 2 }, 0, 3398, trMoney)).toEqual(['2 yetişkin: kişi başı ₺1.699,00', '2 bebek: kucakta ücretsiz']);
  });
  it('English', () => {
    expect(fareBreakdownLines(offer, { adults: 2, children: 2, infants: 1 }, 0, 3398 + 2548.5, enMoney, t)).toEqual(['2 adults: ₺1,699.00 each', '2 children: ₺1,274.25 each', '1 infant: on a lap, free']);
    expect(fareBreakdownLines(offer, { adults: 1, children: 1, infants: 0 }, 10, withServiceFee(2973.25, 10, 2), enMoney, t)).toEqual(['1 adult: ₺1,709.00', '1 child: ₺1,284.25']);
    expect(t(CHILD_FARE_HINT)).toMatch(/^On Waylo's own flights/);
  });
  it('joinSentences puts a full stop between a rule and the fee note', () => {
    expect(joinSentences('19.01.2027 11:45 saatine kadar ücretsiz iptal', 'Hizmet bedeli iade edilmez.')).toBe('19.01.2027 11:45 saatine kadar ücretsiz iptal. Hizmet bedeli iade edilmez.');
  });
});

describe('party totals', () => {
  it('uses the server price, else the child fare for children', () => {
    expect(partyFareTotal(offer, 2, 1, 1)).toBe(4672.25);
    expect(partyFareTotal({ ...offer, groupTotal: 3398, children: 0, infants: 0 }, 2, 1, 1)).toBe(4672.25);
    expect(partyFareTotal({ totalAmount: 1699, currency: 'TRY', childFare: null }, 2, 1, 0)).toBe(5097);
    expect(partyCounts({ adults: 2, childAges: [5], infantAges: [0, 1] })).toEqual({ adults: 2, children: 1, infants: 2 });
    expect(showChildFareHint(0, 0)).toBe(false);
    expect(showChildFareHint(1, 0)).toBe(true);
  });
  it('offerGroupTotal falls back to the child fare, an old server to the adult fare', () => {
    expect(offerGroupTotal({ totalAmount: 1699, currency: 'TRY', childFare: 1274.25 }, 2, 1)).toBe(4672.25);
    expect(offerGroupTotal({ totalAmount: 1699, currency: 'TRY' }, 2, 1)).toBe(5097);
    expect(offerGroupTotal({ totalAmount: 1699, currency: 'TRY', groupTotal: 4000 }, 2, 1)).toBe(4000);
    expect(offerGroupTotal({ totalAmount: 1699, currency: 'TRY' }, 2)).toBe(3398);
  });
});

describe('results with children (D124)', () => {
  const base = { flightNumber: 'X1', airline: 'A', departureAirport: 'IST', arrivalAirport: 'AYT', departureTime: '2027-02-01T08:00:00', arrivalTime: '2027-02-01T09:20:00', cabin: 'ECONOMY', currency: 'TRY', availableSeats: 9, expiresAt: '2027-02-01T00:00:00Z', adults: 1, children: 1, infants: 0 };
  const own = { ...base, offerId: 'own', supplier: 'INTERNAL', totalAmount: 1000, childFare: 750, groupTotal: 1750 } as FlightOffer;
  const duffel = { ...base, offerId: 'duf', supplier: 'DUFFEL', flightNumber: 'TK1', totalAmount: 900, childFare: null, groupTotal: 1800 } as FlightOffer;
  it('sorts one adult and a child by the family total, not the adult fare', () => {
    expect(flightRow(own, 1).price).toBe(1750);
    expect(flightRow(duffel, 1).price).toBe(1800);
    expect(applyFilters([duffel, own], (o) => flightRow(o, 1), DEFAULT_FILTERS).map((o) => o.offerId)).toEqual(['own', 'duf']);
    // a one-adult party without children keeps the per-person price
    expect(flightRow({ ...duffel, children: 0, groupTotal: 900 }, 1).price).toBe(900);
  });
  it('the spoken option line names the family total for a mixed party', () => {
    expect(nbsp(groupA11yText([own, own], undefined, '1 yetişkin, 1 çocuk için'))).toBe('2 seçenek, en düşük ₺1.750,00, 1 yetişkin, 1 çocuk için');
    expect(nbsp(groupA11yText([own, own]))).toBe('2 seçenek, en düşük ₺1.000,00 kişi başı');
    // 7.7: the spoken price is the card's, with the service fee and its note
    expect(nbsp(groupA11yText([own, own], undefined, null, 49.9))).toBe('2 seçenek, en düşük ₺1.049,90 kişi başı (hizmet bedeli dahil)');
    expect(nbsp(groupA11yText([own, own], undefined, '1 yetişkin, 1 çocuk için', 49.9))).toBe('2 seçenek, en düşük ₺1.849,80, 1 yetişkin, 1 çocuk için (hizmet bedeli dahil)');
    expect(nbsp(groupA11yText([own, own], t, 'for 1 adult, 1 child'))).toMatch(/^2 options, from ₺1.750,00, for 1 adult, 1 child$/);
  });
});
