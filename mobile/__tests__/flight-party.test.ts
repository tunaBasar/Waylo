import {
  ageToType, defaultInfantOf, lapAdultChoices, orderTypeText, partyError, partyForText, partyFromParams, partyLimits, partyQuery,
  partyText, partyValid, passengerTypes, seatedIndices, setPartyAge, setPartyCount, typedBirthDateError, typedPassengerTitle,
  typedPassengersPayload, ageFitsType, ADULT_STEPPER_LABEL, CHILD_AGE_OPTIONS, CHILD_STEPPER_LABEL, INVALID_PASSENGERS_TEXT, PASSENGER_AGE_MISMATCH_TEXT, type Party,
} from '@/features/flights/party';
import { flightErrorText } from '@/features/flights/passengers';
import { orderPassengerLines } from '@/features/flights/extras';
import { cartFlightLegs } from '@/features/flights/serviceFee';

const party = (adults: number, childAges: (number | null)[] = [], infantAges: (number | null)[] = []): Party => ({ adults, childAges, infantAges });

describe('party validation', () => {
  it('accepts the contract ranges', () => {
    expect(partyValid(party(1))).toBe(true);
    expect(partyValid(party(2, [8, 4], [1]))).toBe(true);
    expect(partyValid(party(1, [2, 3, 4, 5, 6, 7, 8, 11]))).toBe(true);
  });
  it('rejects bad counts and ages with the contract text', () => {
    expect(partyValid(party(0))).toBe(false);
    expect(partyValid(party(2, [5, 5, 5, 5, 5, 5, 5, 5]))).toBe(false); // 10 seated
    expect(partyValid(party(1, [], [0, 1]))).toBe(false); // two infants, one adult
    expect(partyValid(party(1, [1]))).toBe(false);
    expect(partyValid(party(1, [18]))).toBe(false);
    expect(partyValid(party(1, [], [2]))).toBe(false);
    expect(partyValid(party(1, [null]))).toBe(false);
    expect(partyError(party(1, [null]))).toBe(INVALID_PASSENGERS_TEXT);
    expect(INVALID_PASSENGERS_TEXT).toBe('Yolcu sayısı veya yaşları geçersiz.');
  });
  it('keeps steppers in bounds', () => {
    expect(partyLimits(party(2, [5], [0, 1]))).toEqual({ adults: [2, 8], children: [0, 7], infants: [0, 2] });
    expect(setPartyCount(party(2, [], [0, 1]), 'ADULT', 1).adults).toBe(2);
    expect(setPartyCount(party(1), 'INFANT', 2).infantAges).toEqual([null]);
    expect(setPartyCount(party(3, [4]), 'CHILD', 3).childAges).toEqual([4, null, null]);
    expect(setPartyCount(party(3, [4, 5]), 'CHILD', 1).childAges).toEqual([4]);
    expect(setPartyAge(party(1, [null, null]), 'CHILD', 1, 8).childAges).toEqual([null, 8]);
  });
  it('texts and query', () => {
    expect(partyText(party(2, [8], [1]))).toBe('2 yetişkin, 1 çocuk, 1 bebek');
    expect(partyText({ adults: 1, children: 0, infants: 0 })).toBe('1 yetişkin');
    expect(partyForText(party(2, [8], [1]))).toBe('2 yetişkin, 1 çocuk, 1 bebek için');
    expect(partyQuery(party(2, [8, 4], [1]))).toEqual({ adults: '2', childAges: '8,4', infantAges: '1' });
    expect(partyQuery(party(3))).toEqual({ adults: '3' });
  });
  it('reads route params, invalid mixes fall back to adults', () => {
    expect(partyFromParams(2, '8,4', '1')).toEqual(party(2, [8, 4], [1]));
    expect(partyFromParams(1, undefined, '0,1')).toEqual(party(1));
  });
});

describe('age to type on a date', () => {
  it('uses the travel day', () => {
    expect(ageToType('2024-12-21', '2026-12-20')).toBe('INFANT');
    expect(ageToType('2024-12-20', '2026-12-20')).toBe('CHILD');
    expect(ageToType('2014-12-21', '2026-12-20')).toBe('CHILD');
    expect(ageToType('2014-12-20', '2026-12-20')).toBe('CHILD');
    expect(ageToType('2008-12-21', '2026-12-20')).toBe('CHILD');
    expect(ageToType('2008-12-20', '2026-12-20')).toBe('ADULT');
    expect(ageToType('2027-01-01', '2026-12-20')).toBeNull();
    expect(ageToType('bad', '2026-12-20')).toBeNull();
  });
  it('birth date errors per type', () => {
    expect(typedBirthDateError('CHILD', '', '2026-12-20')).toBe('Doğum tarihini girin.');
    expect(typedBirthDateError('CHILD', '2018-05-01', '2026-12-20')).toBeNull();
    expect(typedBirthDateError('INFANT', '2018-05-01', '2026-12-20')).toBe(PASSENGER_AGE_MISMATCH_TEXT);
    expect(typedBirthDateError('ADULT', '1990-05-01', '2026-12-20')).toBeNull();
    // D119: a child is 2-17; 12-17 also fits an (INTERNAL) adult card
    expect(typedBirthDateError('CHILD', '2011-06-01', '2026-12-20')).toBeNull();
    expect(typedBirthDateError('CHILD', '2008-12-20', '2026-12-20')).toBe(PASSENGER_AGE_MISMATCH_TEXT);
    expect(typedBirthDateError('ADULT', '2011-06-01', '2026-12-20')).toBeNull();
    expect(typedBirthDateError('ADULT', '2016-06-01', '2026-12-20')).toBe(PASSENGER_AGE_MISMATCH_TEXT);
    expect([ageFitsType(17, 'CHILD'), ageFitsType(18, 'CHILD'), ageFitsType(12, 'ADULT'), ageFitsType(11, 'ADULT')]).toEqual([true, false, true, false]);
  });
});

describe('D119 teens', () => {
  it('labels and child ages 2..17', () => {
    expect(ADULT_STEPPER_LABEL).toBe('Yetişkin (18 yaş ve üzeri)');
    expect(CHILD_STEPPER_LABEL).toBe('Çocuk (2-17 yaş)');
    expect(CHILD_AGE_OPTIONS).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(partyValid(party(1, [14, 17]))).toBe(true);
    expect(partyValid(party(1, [11]))).toBe(true);
  });
});

describe('infants and payload', () => {
  const types = passengerTypes(party(2, [8], [1, 0]));
  it('orders types adults, children, infants', () => {
    expect(types).toEqual(['ADULT', 'ADULT', 'CHILD', 'INFANT', 'INFANT']);
    expect(seatedIndices(types)).toEqual([0, 1, 2]);
    expect(typedPassengerTitle(2, 'CHILD')).toBe('3. yolcu · Çocuk');
  });
  it('defaults infantOf to the first adult without an infant', () => {
    expect(defaultInfantOf(types, [])).toEqual([0, 1]);
    expect(defaultInfantOf(types, [1, null])).toEqual([1, 0]);
    expect(defaultInfantOf(types, [1, 1])).toEqual([1, 0]);
    expect(defaultInfantOf(types, [2, null])).toEqual([0, 1]);
    expect(lapAdultChoices(types, [1, 0], 0)).toEqual([1]);
    expect(lapAdultChoices(passengerTypes(party(3, [], [0])), [2], 0)).toEqual([0, 1, 2]);
  });
  it('payload carries type and infantOf in order', () => {
    const list = [{ n: 'inf' }, { n: 'a1' }, { n: 'c' }, { n: 'a2' }];
    const out = typedPassengersPayload(list, ['INFANT', 'ADULT', 'CHILD', 'ADULT'], [3]);
    expect(out).toEqual([
      { n: 'a1', type: 'ADULT' }, { n: 'a2', type: 'ADULT' }, { n: 'c', type: 'CHILD' }, { n: 'inf', type: 'INFANT', infantOf: 1 },
    ]);
    expect(typedPassengersPayload([{ n: 'a' }], ['ADULT'], [])).toEqual([{ n: 'a', type: 'ADULT' }]);
  });
  it('order detail type texts and error codes', () => {
    expect(orderTypeText('CHILD')).toBe('Çocuk');
    expect(orderTypeText('INFANT')).toBe('Bebek, kucakta');
    expect(orderTypeText('ADULT')).toBeNull();
    expect(flightErrorText('INVALID_PASSENGERS')).toBe('Yolcu sayısı veya yaşları geçersiz.');
    expect(flightErrorText('PASSENGER_AGE_MISMATCH')).toBe('Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.');
    expect(flightErrorText('SEAT_NOT_FOR_INFANT')).toBe('Kucaktaki bebek için koltuk seçilmez.');
  });
  it('order lines show the type, the fee counts seated passengers only', () => {
    expect(orderPassengerLines([
      { index: 0, firstName: 'Ayşe', lastName: 'Yılmaz', type: 'ADULT' },
      { index: 1, firstName: 'Can', lastName: 'Yılmaz', type: 'CHILD' },
      { index: 2, firstName: 'Ece', lastName: 'Yılmaz', type: 'INFANT' },
    ])).toEqual(['1. yolcu: Ayşe Yılmaz', '2. yolcu: Can Yılmaz · Çocuk', '3. yolcu: Ece Yılmaz · Bebek, kucakta']);
    expect(cartFlightLegs([{ vertical: 'FLIGHT', request: { flightPassengers: [{ type: 'ADULT' }, { type: 'CHILD' }, { type: 'INFANT', infantOf: 0 }] } }])).toBe(2);
    expect(cartFlightLegs([{ vertical: 'FLIGHT', request: { flightPassengers: [{}, {}] } }, { vertical: 'FLIGHT', request: {} }])).toBe(3);
  });
});
