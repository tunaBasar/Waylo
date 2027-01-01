import { ideaLines, planFromIdea, tripIdeasError, tripIdeasQuery, type TripIdea } from '../src/features/plan/tripIdeas';

// TRIP-BUDGET-CONTRACT (D141): twin of frontend/test/trip-ideas.test.mjs.
const t = (k: string, v: Record<string, string | number> = {}) => k.replace(/\{(\w+)\}/g, (_, n) => String(v[n]));
const stay = { hotelId: 'h1', hotelName: 'Deniz Otel', stars: 3, nights: 4, total: 4000 };
const input = { origin: 'Kayseri', checkIn: '2027-02-08', checkOut: '2027-02-12', adults: 1, childAges: [] as number[], infantAges: [] as number[], budget: 6000 };
const idea = (o: Partial<TripIdea>): TripIdea => ({ city: 'Trabzon', stay, bus: null, flight: null, known: 'STAY_ONLY', sum: null, fitsBudget: true, origin: false, ...o });

describe('trip ideas', () => {
  it('writes "=" only when every part is known', () => {
    const bus = { mode: 'BUS' as const, total: 2700, outCompany: 'Metro', outDeparture: null, outArrival: '2027-02-09T06:10:00', backDeparture: null, arrivesLate: true };
    const l = ideaLines(idea({ bus, known: 'STAY_AND_BUS', sum: 6700 }), t);
    expect(l.main).toBe('Trabzon: otel 4 gece 4.000 TL + otobüs gidiş dönüş 2.700 TL = 6.700 TL');
    expect(l.late).toBe('varış 9 Şubat 06.10: ilk gece otelde kalmazsınız.');
    expect(ideaLines(idea({ city: 'Uzungöl' }), t).main).toBe('Uzungöl: otel 4 gece 4.000 TL, yol hariç. Uçuşlara bakın.');
  });
  it('checks the bounds and builds the query', () => {
    expect(tripIdeasError(input, '2027-01-01')).toBeNull();
    expect(tripIdeasError({ ...input, checkOut: '2027-03-12' }, '2027-01-01')).toMatch(/30 gece/);
    expect(tripIdeasQuery({ ...input, infantAges: [1] })).toBe('origin=Kayseri&checkIn=2027-02-08&checkOut=2027-02-12&adults=1&childrenAges=1&budget=6000');
  });
  it('opens the plan with hotel, dates and transport', () => {
    const p = planFromIdea(idea({ known: 'STAY_AND_FLIGHT', sum: 9000 }), input);
    expect(p).toMatchObject({ hotel: { id: 'h1' }, checkIn: '2027-02-08', checkOut: '2027-02-12', transport: 'FLIGHT' });
    expect(p.origin).toBeUndefined();
  });
});
