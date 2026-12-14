import {
  bagOptionText, bagQuantity, bagsLineText, bagsOfPassenger, bagsRequest, bagsTotal, cabinText, duffelPassengersPayload, emptyTraveller,
  keepOfferedBags, orderPassengerLines, passengerNamesText, passengerTitle, searchCabin, SEARCH_CABINS, seatNumbersText, setBagQuantity, titleOf, travellersFor,
  type ChosenBag, type OfferBag,
} from '@/features/flights/extras';
import { BAG_UNAVAILABLE_TEXT, DUFFEL_ERROR_MESSAGES } from '@/features/flights/duffel';
import { flightErrorText } from '@/features/flights/passengers';

const eq = (a: unknown, b: unknown) => expect(a).toEqual(b);
const tl = (v: number) => `₺${v}`;

const BAG: OfferBag = { id: 'ase_1', passengerIndex: 0, segmentIndexes: [0, 1], kind: 'CHECKED', maxWeightKg: 23, maxQuantity: 2, price: 1250 };
const BAG2: OfferBag = { id: 'ase_2', passengerIndex: 1, segmentIndexes: [0], kind: 'CARRY_ON', maxWeightKg: 8, maxQuantity: 1, price: 400.5 };

describe('cabin choice (D112 1, 4)', () => {
  it('offers Ekonomi and Business and reads any input', () => {
    eq(SEARCH_CABINS.map((c) => c.label), ['Ekonomi', 'Business']);
    eq(searchCabin('BUSINESS'), 'BUSINESS');
    eq(searchCabin(['BUSINESS']), 'BUSINESS');
    eq(searchCabin('FIRST'), 'ECONOMY');
    eq(searchCabin(undefined), 'ECONOMY');
    eq([cabinText('ECONOMY'), cabinText('PREMIUM_ECONOMY'), cabinText('BUSINESS'), cabinText('FIRST')], ['Ekonomi', 'Premium Ekonomi', 'Business', 'First']);
  });
});

describe('extra bags (D112 2, 4)', () => {
  it('texts an option', () => {
    eq(bagOptionText(BAG), '23 kg valiz · ₺1.250');
    eq(bagOptionText(BAG2), '8 kg kabin bagajı · ₺401');
    eq(bagOptionText({ kind: 'CHECKED', maxWeightKg: null, price: 1250 }), 'Valiz · ₺1.250');
  });

  it('steps 0..maxQuantity, totals and builds the request', () => {
    let chosen: ChosenBag[] = [];
    chosen = setBagQuantity(chosen, BAG, 1);
    chosen = setBagQuantity(chosen, BAG, 5);
    eq(bagQuantity(chosen, 'ase_1'), 2);
    chosen = setBagQuantity(chosen, BAG2, 1);
    eq(bagsTotal(chosen), 2900.5);
    eq(bagsRequest(chosen), [{ id: 'ase_1', quantity: 2 }, { id: 'ase_2', quantity: 1 }]);
    eq(bagsLineText(chosen, tl), 'Ek bagaj ₺2900.5');
    chosen = setBagQuantity(chosen, BAG, -1);
    eq(chosen, [{ id: 'ase_2', passengerIndex: 1, quantity: 1, price: 400.5 }]);
    eq(setBagQuantity([], BAG, 0), []);
    eq(bagsLineText([], tl), null);
    eq(bagsOfPassenger([BAG, BAG2], 1), [BAG2]);
  });

  it('keeps only bags still offered after a reload', () => {
    const chosen = setBagQuantity(setBagQuantity([], BAG, 2), BAG2, 1);
    eq(keepOfferedBags(chosen, [{ ...BAG, maxQuantity: 1 }]), [{ id: 'ase_1', passengerIndex: 0, quantity: 1, price: 1250 }]);
  });

  it('maps BAG_UNAVAILABLE to the contract text', () => {
    eq(BAG_UNAVAILABLE_TEXT, 'Seçtiğiniz bagaj artık sunulmuyor. Lütfen yeniden seçin.');
    eq(DUFFEL_ERROR_MESSAGES.BAG_UNAVAILABLE, BAG_UNAVAILABLE_TEXT);
    eq(flightErrorText('BAG_UNAVAILABLE'), BAG_UNAVAILABLE_TEXT);
  });
});

describe('Duffel passengers (D112 3)', () => {
  it('builds one entry per adult with the lead contact once', () => {
    const list = travellersFor(2, [{ ...emptyTraveller(), firstName: ' Ayşe ', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-21' }]);
    list[1] = { ...list[1], firstName: 'Mehmet', lastName: 'Yılmaz', gender: 'MALE', birthDate: '1988-01-02', passportNumber: ' U123 ', passportCountry: 'tr', passportExpiry: '2031-01-01' };
    eq(duffelPassengersPayload(list, { email: ' a@b.co ', phone: '+905321112233' }, false), [
      { firstName: 'Ayşe', lastName: 'Yılmaz', title: 'MS', gender: 'FEMALE', birthDate: '1990-05-21', email: 'a@b.co', phone: '+905321112233' },
      { firstName: 'Mehmet', lastName: 'Yılmaz', title: 'MR', gender: 'MALE', birthDate: '1988-01-02' },
    ]);
    eq(duffelPassengersPayload(list, { email: 'a@b.co', phone: '+905321112233' }, true)[1],
      { firstName: 'Mehmet', lastName: 'Yılmaz', title: 'MR', gender: 'MALE', birthDate: '1988-01-02', passportNumber: 'U123', passportCountry: 'TR', passportExpiry: '2031-01-01' });
    eq(titleOf(''), '');
    eq(travellersFor(1, list).length, 1);
    eq(passengerTitle(1), '2. yolcu');
  });

  it('texts the cart lines', () => {
    eq(passengerNamesText({ flightPassengers: [{ firstName: 'Ayşe', lastName: 'Yılmaz' }, { firstName: 'Mehmet', lastName: 'Yılmaz' }] }), 'Yolcular: Ayşe Yılmaz, Mehmet Yılmaz');
    eq(passengerNamesText({ flightPassengers: [{ firstName: 'Ayşe', lastName: 'Yılmaz' }] }), null);
    eq(passengerNamesText({}), null);
    eq(seatNumbersText([{ designator: '14C' }, { designator: '14D' }]), 'Koltuklar: 14C, 14D');
    eq(seatNumbersText([{ designator: '14C' }]), 'Koltuk: 14C');
    eq(seatNumbersText([]), null);
  });

  it('texts the order detail passengers and the new error codes', () => {
    eq(orderPassengerLines([{ index: 1, firstName: 'Mehmet', lastName: 'Yılmaz', seats: [], bags: [{ kind: 'CARRY_ON', maxWeightKg: 8, quantity: 1 }] },
      { index: 0, firstName: 'Ayşe', lastName: 'Yılmaz', seats: ['2A'], bags: [{ kind: 'CHECKED', maxWeightKg: 23, quantity: 1 }] }]),
    ['1. yolcu: Ayşe Yılmaz · Koltuk 2A · 1 x 23 kg valiz', '2. yolcu: Mehmet Yılmaz · 1 x 8 kg kabin bagajı']);
    eq(orderPassengerLines(null), []);
    eq(flightErrorText('PASSENGER_COUNT_MISMATCH'), 'Bu teklif farklı bir yolcu sayısı için. Lütfen yeniden arama yapın.');
    eq(flightErrorText('INVALID_CABIN'), 'Geçersiz kabin seçimi. Lütfen yeniden arama yapın.');
  });
});
