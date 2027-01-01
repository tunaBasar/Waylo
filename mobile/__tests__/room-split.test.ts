import { expandSplitRooms, roomParties, roomSpecials, splitQuote } from '@/features/cart/room-split';

const money = (a: number, c: string) => `${a.toFixed(2)} ${c}`;
const quote = { quoteId: 'q', hotelId: 'h', roomTypeId: 'r', ratePlanId: 'p', checkIn: '2027-02-01', checkOut: '2027-02-03', rooms: 3,
  adults: 5, childrenAges: [4, 9], roomGuests: [{ adults: 2, children: 1 }, { adults: 2, children: 1 }, { adults: 1, children: 0 }],
  currency: 'TRY', totalAmount: 3000.01 };

test('D146 twin: parties, specials, the kuruş check and the expansion', async () => {
  expect(roomParties(quote)).toEqual([{ adults: 2, childrenAges: [4] }, { adults: 2, childrenAges: [9] }, { adults: 1, childrenAges: [] }]);
  expect(roomSpecials({ text: 'Sessiz', guestNames: [['Can A'], []] }, 2)).toEqual([{ text: 'Bütün odalar için: Sessiz', guestNames: [['Can A']] }, undefined]);
  let n = 0;
  const prices = [1200.01, 1200, 600];
  const create = async () => ({ quoteId: `s${n}`, totalAmount: prices[n++], currency: 'TRY' });
  expect(await splitQuote(quote, 9, create, money)).toEqual({ ok: true, quoteIds: ['s0', 's1', 's2'] });
  n = 0;
  const off = await splitQuote({ ...quote, totalAmount: 3000 }, 9, create, money);
  expect(off.ok).toBe(false);
  n = 0;
  const out = await expandSplitRooms([{ vertical: 'HOTEL', request: { quoteId: 'q' }, splitRooms: true }], async () => quote, create, money);
  expect(out.lines.map((l) => l.request.quoteId)).toEqual(['s0', 's1', 's2']);
});

describe('#e15fcad9 room 2+ lead guest (app twin)', () => {
  it('makes the first typed name of room 2 its lead guest and asks for a surname of a single word', async () => {
    const { expandSplitRooms: expand, splitNameProblem: problem } = jest.requireActual('../src/features/cart/room-split');
    const q = { quoteId: 'q', hotelId: 'h', roomTypeId: 'r', ratePlanId: 'p', checkIn: '2027-02-01', checkOut: '2027-02-03', rooms: 2,
      adults: 4, childrenAges: [], roomGuests: [{ adults: 2, children: 0 }, { adults: 2, children: 0 }], currency: 'TRY', totalAmount: 2000 };
    const create = async () => ({ quoteId: 's', totalAmount: 1000, currency: 'TRY' });
    const out = (await expand([{ vertical: 'HOTEL', request: { quoteId: 'q' }, special: { text: '', guestNames: [['Ayten Kaplan'], ['Mert Yalçın', 'Selin Yalçın']] }, splitRooms: true }],
      async () => q, create, (a: number) => String(a))).lines;
    expect([out[1].request.guestFirstName, out[1].request.guestLastName, out[1].special?.guestNames]).toEqual(['Mert', 'Yalçın', [['Selin Yalçın']]]);
    expect(problem({ text: '', guestNames: [[], ['Mert']] }, 2)).toBe('2. oda için ilk misafirin adını ve soyadını yazın.');
  });
});
