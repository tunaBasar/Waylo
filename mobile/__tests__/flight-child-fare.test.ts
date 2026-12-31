import en from '../src/locales/en.json';
import { translate, type Dictionary } from '@/i18n/i18n';
import { CHILD_FARE_HINT, fareBreakdownText, partyCounts, partyFareTotal, showChildFareHint } from '@/features/flights/childFare';
import { offerGroupTotal, withServiceFee } from '@/features/flights/passengers';

// FLIGHT-CHILDREN-CONTRACT 8 (D124): twin of frontend/test/flight-child-fare.test.mjs.
const t = (s: string, v?: Record<string, string | number>) => translate(en as unknown as Dictionary, 'en', s, v);
const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');
const trMoney = (v: number) => nbsp(new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol' }).format(v));
const enMoney = (v: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol' }).format(v);
const offer = { totalAmount: 1699, childFare: 1274.25, currency: 'TRY', adults: 2, children: 1, infants: 1, groupTotal: 4672.25 };
const party = { adults: 2, children: 1, infants: 1 };

describe('child fare breakdown', () => {
  it('adds up to the group total without a fee', () => {
    expect(fareBreakdownText(offer, party, 0, offer.groupTotal, trMoney)).toBe('2 yetişkin için kişi başı ₺1.699,00, 1 çocuk için kişi başı ₺1.274,25, 1 bebek kucakta ücretsiz');
  });
  it('names the service fee and adds up to the shown total to the kuruş', () => {
    const shown = withServiceFee(offer.groupTotal, 49.9, 3);
    expect(shown).toBe(4821.95);
    expect(fareBreakdownText(offer, party, 49.9, shown, trMoney)).toBe('2 yetişkin için kişi başı ₺1.748,90, 1 çocuk için kişi başı ₺1.324,15, 1 bebek kucakta ücretsiz (hizmet bedeli dahil)');
  });
  it('is null without childFare, for adults only, or when the parts would not add up', () => {
    expect(fareBreakdownText({ ...offer, childFare: null }, party, 0, offer.groupTotal, trMoney)).toBeNull();
    expect(fareBreakdownText({ ...offer, childFare: undefined }, party, 0, offer.groupTotal, trMoney)).toBeNull();
    expect(fareBreakdownText(offer, { adults: 2, children: 0, infants: 0 }, 0, 3398, trMoney)).toBeNull();
    expect(fareBreakdownText(offer, party, 0, offer.groupTotal + 0.01, trMoney)).toBeNull();
  });
  it('infants only', () => {
    expect(fareBreakdownText({ ...offer, children: 0, groupTotal: 3398 }, { adults: 2, children: 0, infants: 2 }, 0, 3398, trMoney)).toBe('2 yetişkin için kişi başı ₺1.699,00, 2 bebek kucakta ücretsiz');
  });
  it('English', () => {
    expect(fareBreakdownText(offer, party, 0, offer.groupTotal, enMoney, t)).toBe('2 adults at ₺1,699.00 each, 1 child at ₺1,274.25 each, 1 lap infant free');
    expect(fareBreakdownText(offer, { adults: 1, children: 2, infants: 0 }, 10, withServiceFee(4247.5, 10, 3), enMoney, t)).toBe('1 adult at ₺1,709.00 each, 2 children at ₺1,284.25 each (service fee included)');
    expect(t(CHILD_FARE_HINT)).toMatch(/^On Waylo's own flights/);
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
