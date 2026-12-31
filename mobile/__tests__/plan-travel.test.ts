/** PERSONA-FIXES 12.1, 12.2, 12.3, 12.9: same cases as web frontend/test/plan.test.mjs. */
import type { CartItem } from '@/api';
import {
  arrivalNightText, arrivesAfterCheckIn, BUS_NEXT_DAY_TEXT, busDateLabel, busPartyHint, busSeatShortText, busSeatsNeeded, clockFrom,
  legNotes, outboundBusPhone, parseBusParty, planListHeading, returnNightText,
} from '@/features/plan/plan';
import { buildBusReturn } from '@/features/returnState';

describe('12.2 bus party', () => {
  it('seats for adults and children, a baby on a lap; old links with only adults keep working', () => {
    const fam = parseBusParty({ adults: '2', children: '1', infants: '1' });
    expect(fam).toEqual({ adults: 2, children: 1, infants: 1 });
    expect(busSeatsNeeded(fam!)).toBe(3);
    expect(busPartyHint(fam)).toBe('Planınızda 2 yetişkin, 1 çocuk, 1 bebek var: 3 koltuk seçin. Bebek kucakta yolculuk eder.');
    expect(busPartyHint({ adults: 2, children: 1, infants: 0 })).toBe('Planınızda 2 yetişkin, 1 çocuk var: 3 koltuk seçin.');
    expect(busPartyHint({ adults: 1, children: 0, infants: 1 })).toBe('Planınızda 1 yetişkin, 1 bebek var: 1 koltuk seçin. Bebek kucakta yolculuk eder.');
    expect(parseBusParty({ adults: '1', infants: '3' })).toEqual({ adults: 1, children: 0, infants: 1 });
    expect(parseBusParty({ children: '2' })).toBeNull();
    expect(busPartyHint(parseBusParty({ adults: '3' }))).toBe('Planınızda 3 yetişkin var: 3 koltuk seçin.');
    expect(busSeatShortText(3, 2)).toBe('Planınızda 3 kişi için koltuk gerekiyor, bu seferde 2 koltuk seçtiniz.');
    expect(busSeatShortText(3, 3)).toBeNull();
    expect(buildBusReturn({ from: 'Ankara', to: 'Antalya', date: '2027-01-20', adults: 2, children: 1, infants: 1 })).toBe('/bus?from=Ankara&to=Antalya&date=2027-01-20&adults=2&children=1&infants=1');
    expect(buildBusReturn({ from: 'A', to: 'B', date: '2027-01-20', adults: 2, children: 0, infants: 0 })).toBe('/bus?from=A&to=B&date=2027-01-20&adults=2');
  });
});

describe('12.3 travel days against hotel nights', () => {
  it('first night on the road, last night missed, suffix of the clock', () => {
    expect(arrivalNightText('2027-01-20', '2027-01-21T05:00')).toBe("Otele 21.01 saat 05:00'ten sonra varırsınız, 20.01 gecesi yolda geçer.");
    expect(arrivalNightText('2027-01-20', '2027-01-20T23:30')).toBeNull();
    expect(returnNightText('2027-01-23', '2027-01-22T21:00')).toBe('Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız.');
    expect(returnNightText('2027-01-23', '2027-01-23T10:00')).toBeNull();
    expect(clockFrom('05:00')).toBe("05:00'ten");
    expect(clockFrom('21:30')).toBe("21:30'dan");
    expect(clockFrom('06:40')).toBe("06:40'tan");
    expect(clockFrom('09:00')).toBe("09:00'dan");
    expect(clockFrom('12:00')).toBe("12:00'den");
    expect(BUS_NEXT_DAY_TEXT).toBe('Ertesi gün varır, ilk gece yolda geçer');
    expect(arrivesAfterCheckIn('2027-01-20', '2027-01-20T21:00:00', '2027-01-21T05:00:00')).toBe(true);
    expect(arrivesAfterCheckIn('2027-01-20', '2027-01-20T08:00:00', '2027-01-20T16:00:00')).toBe(false);
    expect(arrivesAfterCheckIn('2027-01-20', '2027-01-23T21:00:00', '2027-01-24T05:00:00')).toBe(false);
    expect(arrivesAfterCheckIn(null, '2027-01-20T21:00:00', '2027-01-21T05:00:00')).toBe(false);
  });

  it('legNotes under a planned bus or flight item; 12.9 phone of the outbound bus and the return label', () => {
    const plan = { adults: 2, childAges: [14], infantAges: [1], checkIn: '2027-01-20', checkOut: '2027-01-23', hotel: { city: 'Antalya' } };
    const bus = (id: string, from: string, to: string, departAt: string, arriveAt: string, seats: number, phone?: string): CartItem => ({
      id, vertical: 'BUS', label: `Firma · ${from} - ${to}`, amount: 1, currency: 'TRY', when: { departAt, arriveAt, from, to },
      request: { tripId: 't', passengers: Array.from({ length: seats }, () => ({})), ...(phone ? { contactPhone: phone } : {}) },
    });
    const out = bus('o', 'Ankara', 'Antalya', '2027-01-20T21:00', '2027-01-21T05:00', 2, '05321234567');
    expect(legNotes(out, plan)).toEqual([
      'Planınızda 3 kişi için koltuk gerekiyor, bu seferde 2 koltuk seçtiniz.',
      "Otele 21.01 saat 05:00'ten sonra varırsınız, 20.01 gecesi yolda geçer.",
    ]);
    const back = bus('r', 'Antalya', 'Ankara', '2027-01-22T21:00', '2027-01-23T05:00', 3);
    expect(legNotes(back, plan)).toEqual(['Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız.']);
    expect(legNotes(bus('x', 'Ankara', 'İzmir', '2027-01-20T21:00', '2027-01-21T05:00', 1), plan)).toEqual([]);
    expect(legNotes(out, null)).toEqual([]);
    const flight: CartItem = { id: 'f', vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: {}, trip: { flightNumber: 'TK1', departureDate: '2027-01-22' },
      when: { departAt: '2027-01-22T19:00', arriveAt: '2027-01-22T20:10', from: 'AYT', to: 'ESB' } };
    expect(legNotes(flight, { ...plan, route: { mode: 'FLIGHT', origin: { value: 'ESB' } } })).toEqual(['Dönüşünüz 22.01, otel çıkışınız 23.01: son gece otelde kalmazsınız.']);
    expect(outboundBusPhone([out, back], plan)).toBe('05321234567');
    expect(outboundBusPhone([back], plan)).toBe('');
    expect(busDateLabel(true, 'RETURN')).toBe('Dönüş tarihi');
    expect(busDateLabel(false, 'RETURN')).toBe('Gidiş tarihi');
    expect(busDateLabel(true, 'OUT')).toBe('Gidiş tarihi');
  });
});

describe('12.1 the district survives the planner', () => {
  it('names both in the list heading', () => {
    expect(planListHeading('Antalya', 'Kaş')).toBe('Kaş (Antalya) otelleri');
    expect(planListHeading('Antalya', null)).toBe('Antalya otelleri');
  });
});
