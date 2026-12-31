// PERSONA-FIXES-CONTRACT 7.2 to 7.7 (lane ucus), app twins: cart rule per item kind, error item names, exit rows, ages, fee.
import { identityNeed, identitiesReady, identityReason, itemIdentitiesOk, markPendingIdentities, needsIdentity, stripIdentities, withPassportNumbers } from '../src/features/cart/identity';
import { itemFailPrefix } from '../src/features/cart/display';
import { cartItemPolicyText, orderItemPolicyText } from '../src/features/format';
import { dropBarredExitSeats, EXIT_ROW_TEXT, exitRowBarred, exitSeatKeys, internalSeatPriceText, layoutFromOffer, layoutSeats, seatForPassenger } from '../src/features/flights/seatMap';
import { MAX_PASSENGERS_TEXT, overPassengerLimit, partyAges, typedBirthDateError, typedPassengerTitle } from '../src/features/flights/party';
import { flightErrorText, priceNoteText, totalsText, withServiceFee } from '../src/features/flights/passengers';
import { fareChips } from '../src/features/flights/fareStrip';
import { cartFlightLegs, cartItemShownAmount, serviceFeeTotal } from '../src/features/flights/serviceFee';
import { missingReturns, onlyOutboundText, returnDateParam } from '../src/features/flights/roundTrip';
import { splitErrorMessage } from '../src/features/split/rules';
import type { CartItem } from '../src/api';

jest.mock('expo-secure-store', () => ({}));

const item = (id: string, vertical: CartItem['vertical'], request: Record<string, unknown>): CartItem =>
  ({ id, vertical, label: id, amount: 100, currency: 'TRY', request }) as CartItem;
const internal = () => item('i', 'FLIGHT', { offerId: 'o1', flightPassengers: [{ firstName: 'Ali', lastName: 'Veli', identityType: 'TCKN', identityNumber: '10000000146' }] });
const duffelNoPassport = () => item('d', 'FLIGHT', { offerId: 'DFL.off_1', flightPassengers: [{ firstName: 'Ali', lastName: 'Veli' }], passengerGender: 'm', passengerBirthDate: '1990-01-01' });
const duffelPassport = () => item('p', 'FLIGHT', { offerId: 'DFL.off_2', flightPassengers: [{ firstName: 'Ali', lastName: 'Veli' }], passportNumber: 'U1234567', passportCountry: 'DE', passportExpiry: '2030-01-01' });
const bus = () => item('b', 'BUS', { tripId: 't', passengers: [{ seatNo: 1, name: 'Ali', identityType: 'TCKN', identityNumber: '10000000146' }] });

describe('7.2 one cart rule for the button and the fields', () => {
  it('per item kind', () => {
    expect(identityNeed(internal())).toBe('IDENTITY');
    expect(identityNeed(bus())).toBe('IDENTITY');
    expect(identityNeed(duffelNoPassport())).toBe('NONE');
    expect(identityNeed(duffelPassport())).toBe('PASSPORT');
    expect(identityNeed(item('h', 'HOTEL', {}))).toBe('NONE');
  });
  it('a DUFFEL item without passport is ready, also restored from storage (the old cart blocked the button)', () => {
    const restored = markPendingIdentities(stripIdentities([duffelNoPassport()]));
    expect(restored[0].identityPending).toBeUndefined();
    expect(identitiesReady(restored)).toBe(true);
  });
  it('a DUFFEL item with passport asks for the number again after a restore, and is ready once given', () => {
    const [restored] = markPendingIdentities(stripIdentities([duffelPassport()]));
    expect(restored.identityPending).toBe(true);
    expect(itemIdentitiesOk(restored)).toBe(false);
    expect(identityReason([restored])).toMatch(/^1\. kalem \(p\): yolcuların pasaport numarasını/);
    const filled = withPassportNumbers(restored, ['U1234567']);
    expect(needsIdentity(filled)).toBe(false);
    expect(identitiesReady([filled])).toBe(true);
    expect(identityReason([filled])).toBeNull();
  });
  it('INTERNAL and BUS keep asking for the identity after a restore', () => {
    expect(needsIdentity(stripIdentities([internal()])[0])).toBe(true);
    expect(needsIdentity(stripIdentities([bus()])[0])).toBe(true);
    expect(identityReason(stripIdentities([internal()]))).toMatch(/kimlik bilgilerini/);
  });
});

describe('7.3 the failed item is named, the code is Turkish', () => {
  it('prefix from the server message', () => {
    const items = [item('Otel', 'HOTEL', {}), item('ZZ1421 IST → AYT', 'FLIGHT', {})];
    expect(itemFailPrefix({ message: 'Item 1: The FLIGHT item expired' }, items)).toBe('2. kalem (ZZ1421 IST → AYT): ');
    expect(itemFailPrefix({ message: 'no item' }, items)).toBe('');
    expect(itemFailPrefix({ message: 'Item 7: x' }, items)).toBe('');
    expect(flightErrorText('CART_ITEM_EXPIRED')).toMatch(/ayırma süresi doldu/);
    expect(flightErrorText('SEAT_EXIT_ROW')).toBe(EXIT_ROW_TEXT);
  });
});

describe('7.4 exit rows', () => {
  it('adults of 18+ without a lap infant only', () => {
    expect(exitRowBarred(['ADULT', 'ADULT', 'ADULT', 'CHILD'], [0], ['1990-03-01', '2009-01-06', '', '2017-06-01'], '2027-01-05'))
      .toEqual([true, true, false, true]);
  });
  it('a barred passenger loses the exit row seat', () => {
    const keys = exitSeatKeys({ segments: [{ segmentIndex: 0, flightNumber: 'ZZ1', departureAirport: 'IST', arrivalAirport: 'AYT', cabins: [{ cabinClass: 'economy', deck: 0, aisles: 1, wingFirstRow: null, wingLastRow: null, rows: [
      { number: 37, exitRow: true, sections: [[{ type: 'SEAT', designator: '37A', available: true, price: 10 }]] }] }] }] });
    expect(dropBarredExitSeats([{ segmentIndex: 0, designator: '37A', price: 10 }], keys, [true])).toEqual([]);
    expect(dropBarredExitSeats([{ segmentIndex: 0, designator: '37A', price: 10 }], keys, [false])).toHaveLength(1);
  });
});

describe('7.5 and 7.6 ages and the limit of 9', () => {
  it('titles and age mismatch', () => {
    expect(typedPassengerTitle(2, 'CHILD', 9)).toBe('3. yolcu · Çocuk (9 yaş)');
    expect(partyAges({ adults: 1, childAges: [9], infantAges: [] })).toEqual([null, 9]);
    expect(typedBirthDateError('CHILD', '2012-06-01', '2027-01-05', { index: 2, age: 9 })).toBe('3. yolcu: doğum tarihi aramada yazdığınız yaşla (9) uyuşmuyor.');
  });
  it('limit text', () => {
    expect(MAX_PASSENGERS_TEXT).toBe('Tek seferde en fazla 9 yolcu için bilet alınabilir.');
    expect(overPassengerLimit('30')).toBe(true);
  });
});

describe('7.7 fee in every price', () => {
  it('group line and per person', () => {
    expect(totalsText({ totalAmount: 1650, groupTotal: 3300, currency: 'TRY' }, 2, 49)?.replace(/\u00a0/g, ' ')).toBe('2 yolcu: ₺3.398,00 (hizmet bedeli dahil)');
    expect(withServiceFee(1650, 49, 1)).toBe(1699);
    expect(priceNoteText('kişi başı', 49, 'TRY')).toBe('kişi başı (hizmet bedeli dahil)');
  });
  it('fare strip and cart item lines carry the fee, the lines add up to the total', () => {
    expect(fareChips([{ date: '2027-01-05', minPrice: 1650, currency: 'TRY' }], '2027-01-05', 'Uçuş yok', 49)[0].priceText).toMatch(/^1\.699/);
    const items = [
      item('i2', 'FLIGHT', { offerId: 'o1', flightPassengers: [{ firstName: 'A' }, { firstName: 'B' }] }),
      { ...item('d', 'FLIGHT', { offerId: 'DFL.x', flightPassengers: [{ firstName: 'A' }] }), amount: 1699 },
      { ...item('h', 'HOTEL', {}), amount: 7300 },
    ];
    const total = items.reduce((t, i) => t + (i.amount ?? 0), 0) + serviceFeeTotal(49, cartFlightLegs(items));
    expect(items.reduce((t, i) => t + (cartItemShownAmount(i, 49) ?? 0), 0)).toBe(total);
    expect(cartItemShownAmount(items[0], 49)).toBe(198);
  });
});

describe('7.4 per passenger seat map', () => {
  it('a seat without a service for the child is not the child\'s', () => {
    const [exit, old] = layoutSeats(layoutFromOffer({ cabins: [{ cabinClass: 'ECONOMY', deck: 0, aisles: 1, wingFirstRow: null, wingLastRow: null, rows: [
      { number: 37, exitRow: true, sections: [[{ type: 'SEAT', designator: '37A', available: true, price: 1000, passengers: [{ passengerIndex: 0, price: 1000 }] },
        { type: 'SEAT', designator: '37C', available: true, price: 900 }]] }] }] }));
    expect(seatForPassenger(exit, 1).available).toBe(false);
    expect(seatForPassenger(exit, 0).price).toBe(1000);
    expect(seatForPassenger(old, 1)).toBe(old);
  });
});

describe('7.9 round trip and 7.1 split text', () => {
  it('outbound waits for its return', () => {
    expect(onlyOutboundText('2027-02-20')).toBe('Bu yalnız gidiş uçuşu. Dönüş: 20.02.2027');
    expect(returnDateParam('2027-02-20')).toBe('2027-02-20');
    expect(returnDateParam('x')).toBeNull();
    const out = { ...item('o', 'FLIGHT', {}), trip: { flightNumber: 'ZZ1', departureDate: '2027-01-05' }, round: { returnDate: '2027-02-20' } };
    expect(missingReturns([out])).toEqual(['2027-02-20']);
    expect(missingReturns([out, { ...item('r', 'FLIGHT', {}), trip: { flightNumber: 'ZZ2', departureDate: '2027-02-20' } }])).toEqual([]);
  });
  it('split refused for a DUFFEL order says why', () => {
    expect(splitErrorMessage({ status: 409, code: 'SPLIT_HOLD_UNAVAILABLE' })).toBe('Bu siparişteki uçuşun fiyatını havayolu 24 saat tutmadığı için hesap bölüştürülemez.');
  });
});

describe('live 31.12: one airline sentence for DUFFEL, INTERNAL seats in the fare', () => {
  const AIRLINE = 'Havayolunun ücret kurallarına göre iptal ve iade';
  it('cart and order line of a DUFFEL flight', () => {
    const free = { policy: 'FREE_UNTIL', freeHoursBefore: null };
    expect(cartItemPolicyText('FLIGHT', { offerId: 'DFL.off_1' }, { FLIGHT_DUFFEL: free, FLIGHT: free })).toBe(AIRLINE);
    expect(cartItemPolicyText('FLIGHT', { offerId: 'DFL.off_1' }, {})).toBe(AIRLINE);
    expect(cartItemPolicyText('FLIGHT', { offerId: 'o1' }, {})).toBeNull();
    expect(orderItemPolicyText({ vertical: 'FLIGHT', flight: { supplier: 'DUFFEL' }, cancellationPolicy: 'NON_REFUNDABLE' })).toBe(AIRLINE);
    expect(orderItemPolicyText({ vertical: 'FLIGHT', flight: { supplier: 'INTERNAL' }, cancellationPolicy: 'NON_REFUNDABLE' })).toBe('İade edilmez');
  });
  it('INTERNAL seat texts', () => {
    expect(internalSeatPriceText('free')).toBe('bilete dahil');
    expect(internalSeatPriceText('notAllowed')).toBeNull();
  });
});
