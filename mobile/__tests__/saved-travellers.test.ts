import {
  afterOrderAction, ageLine, ageOn, cardChanged, cardToTravellerInput, dedupeActions, duplicateKey, fillCard, fitsType, isoToTrDate, isValidTckn,
  maskIdentity, sortTravellers, travellerErrorText, travellerFormErrors, travellersForCard, travellerToCardFields, trDateToIso, typeOfAge, usedElsewhere,
  EXISTS_TEXT, LIMIT_TEXT, SAVE_FAILED_TEXT, type Traveller,
} from '@/features/travellers/helpers';
import { busPassengerKey, clearPending, flightPassengerKey, setPending, takePending } from '@/features/travellers/pending';
import { needsLogin } from '@/features/auth/gate';

/** Valid TCKN from nine digits (same generator as the Java tests of crm-service and package-booking). */
function tckn(nine: string): string {
  const d = nine.split('').map(Number);
  d[9] = ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10;
  d[10] = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d.join('');
}

const t = (o: Partial<Traveller> = {}): Traveller => ({
  id: 't1', firstName: 'Ayşe', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-01', nationality: 'TR',
  identityType: 'TCKN', identityNumber: '10000000146', maskedIdentity: '*******0146', passportCountry: null, passportExpiry: null,
  lastUsedAt: null, ...o,
});

const busCard = () => ({ seatNo: 3, firstName: '', lastName: '', gender: 'MALE', disabled: false, identityType: 'TCKN', identityNumber: '', nationality: '' });

describe('age on a date and type fit', () => {
  test('full years, birthday not reached yet counts one less', () => {
    expect(ageOn('1990-05-01', '2026-12-14')).toBe(36);
    expect(ageOn('2018-12-15', '2026-12-14')).toBe(7);
    expect(ageOn('2018-12-14', '2026-12-14')).toBe(8);
    expect(ageOn(null, '2026-12-14')).toBeNull();
    expect(ageOn('2030-01-01', '2026-12-14')).toBeNull();
  });
  test('types: infant under 2, child 2-17, adult 18+ (D119)', () => {
    expect(typeOfAge(0)).toBe('INFANT');
    expect(typeOfAge(1)).toBe('INFANT');
    expect(typeOfAge(2)).toBe('CHILD');
    expect(typeOfAge(11)).toBe('CHILD');
    expect(typeOfAge(12)).toBe('CHILD');
    expect(typeOfAge(17)).toBe('CHILD');
    expect(typeOfAge(18)).toBe('ADULT');
    expect(fitsType(t({ birthDate: '2011-06-01' }), 'CHILD', '2026-12-20')).toBe(true);
    expect(fitsType(t({ birthDate: '2008-12-20' }), 'CHILD', '2026-12-20')).toBe(false);
  });
  test('child and infant cards offer only fitting travellers on the travel date; adult cards everyone', () => {
    const kid = t({ birthDate: '2016-06-01' });
    expect(fitsType(kid, 'CHILD', '2026-12-20')).toBe(true);
    expect(fitsType(kid, 'INFANT', '2026-12-20')).toBe(false);
    expect(fitsType(t({ birthDate: '2025-01-10' }), 'INFANT', '2026-12-20')).toBe(true);
    // turns 2 before the travel date: a child, no longer an infant
    expect(fitsType(t({ birthDate: '2024-12-18' }), 'INFANT', '2026-12-20')).toBe(false);
    expect(fitsType(t({ birthDate: null }), 'CHILD', '2026-12-20')).toBe(false);
    expect(fitsType(t({ birthDate: null }), 'ADULT', '2026-12-20')).toBe(true);
  });
  test('list line "Yetişkin · 34 yaş" / "Çocuk · 8 yaş"', () => {
    expect(ageLine(t({ birthDate: '1992-01-01' }), '2026-12-14')).toBe('Yetişkin · 34 yaş');
    expect(ageLine(t({ birthDate: '2018-01-01' }), '2026-12-14')).toBe('Çocuk · 8 yaş');
    expect(ageLine(t({ birthDate: null }), '2026-12-14')).toBeNull();
  });
});

describe('mask, checksum and duplicate key (same vectors as the backend)', () => {
  test('mask', () => {
    expect(maskIdentity('TCKN', '10000000146')).toBe('*******0146');
    expect(maskIdentity('PASSPORT', 'AB12345678')).toBe('****5678');
    expect(maskIdentity(null, null)).toBeNull();
  });
  test('TCKN checksum', () => {
    const ok = tckn('123456789');
    expect(isValidTckn(ok)).toBe(true);
    expect(isValidTckn('10000000146')).toBe(true);
    expect(isValidTckn(ok.slice(0, 10) + String((Number(ok[10]) + 1) % 10))).toBe(false);
    expect(isValidTckn(tckn('023456789'))).toBe(false);
    expect(isValidTckn(ok.slice(1))).toBe(false);
  });
  test('duplicate key folds case, spaces and Turkish i', () => {
    expect(duplicateKey({ firstName: ' İPEK ', lastName: 'ışık', birthDate: '2000-01-01' })).toBe(duplicateKey({ firstName: 'ipek', lastName: 'IŞIK', birthDate: '2000-01-01' }));
    expect(duplicateKey({ firstName: 'Ali', lastName: 'Veli', birthDate: '2000-01-01' })).not.toBe(duplicateKey({ firstName: 'Ali', lastName: 'Veli', birthDate: '2000-01-02' }));
  });
});

describe('traveller to card fields', () => {
  test('TCKN traveller', () => {
    expect(travellerToCardFields(t())).toEqual({
      firstName: 'Ayşe', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-01', identityType: 'TCKN', identityNumber: '10000000146', nationality: '',
    });
  });
  test('passport traveller also gives the Duffel passport fields', () => {
    const p = t({ identityType: 'PASSPORT', identityNumber: 'AB123456', nationality: 'DE', passportCountry: 'DE', passportExpiry: '2030-01-01' });
    expect(travellerToCardFields(p)).toMatchObject({ identityType: 'PASSPORT', identityNumber: 'AB123456', nationality: 'DE', passportNumber: 'AB123456', passportCountry: 'DE', passportExpiry: '2030-01-01' });
  });
  test('a chip fills only the keys the card has, and never the locked bus gender', () => {
    const patch = fillCard(busCard(), t(), ['gender']);
    expect(patch).toEqual({ firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: '' });
    const duffel = { firstName: '', lastName: '', gender: '', birthDate: '', passportNumber: '', passportCountry: '', passportExpiry: '' };
    expect(fillCard(duffel, t())).toEqual({ firstName: 'Ayşe', lastName: 'Yılmaz', gender: 'FEMALE', birthDate: '1990-05-01' });
  });
  test('changed detection after a chip filled the card', () => {
    const card = { ...busCard(), ...fillCard(busCard(), t(), ['gender']) };
    expect(cardChanged(card, t(), ['gender'])).toBe(false);
    expect(cardChanged({ ...card, lastName: 'Yılmaz Demir' }, t(), ['gender'])).toBe(true);
    expect(cardChanged({ ...card, firstName: ' Ayşe ' }, t(), ['gender'])).toBe(false);
  });
});

describe('card to traveller input and after-order actions', () => {
  test('bus TCKN card -> new traveller without a birth date', () => {
    const card = { ...busCard(), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') };
    expect(cardToTravellerInput(card)).toMatchObject({ firstName: 'Ali', lastName: 'Veli', gender: 'MALE', birthDate: null, identityType: 'TCKN', nationality: 'TR' });
  });
  test('bus passport card without expiry keeps the person, leaves the incomplete passport out', () => {
    const card = { ...busCard(), firstName: 'John', lastName: 'Smith', identityType: 'PASSPORT', identityNumber: 'ab 12345', nationality: 'gb' };
    const i = cardToTravellerInput(card);
    expect(i.identityType).toBeNull();
    expect(i.nationality).toBe('GB');
  });
  test('update keeps what the card does not show (birth date) from the saved traveller', () => {
    const base = t();
    const i = cardToTravellerInput({ ...busCard(), firstName: 'Ayşe', lastName: 'Demir', identityNumber: '10000000146' }, base);
    expect(i).toMatchObject({ lastName: 'Demir', birthDate: '1990-05-01', identityType: 'TCKN' });
  });
  test('actions: save when ticked, update when chip card changed and ticked, else used, none for plain cards', () => {
    const plain = { ...busCard(), firstName: 'Ali', lastName: 'Veli', identityNumber: tckn('123456789') };
    expect(afterOrderAction(plain, null, false).kind).toBe('none');
    expect(afterOrderAction(plain, null, true).kind).toBe('save');
    const filled = { ...busCard(), ...fillCard(busCard(), t(), ['gender']) };
    expect(afterOrderAction(filled, t(), true, ['gender'])).toEqual({ kind: 'used', id: 't1' });
    expect(afterOrderAction({ ...filled, lastName: 'Demir' }, t(), false, ['gender'])).toEqual({ kind: 'used', id: 't1' });
    expect(afterOrderAction({ ...filled, lastName: 'Demir' }, t(), true, ['gender']).kind).toBe('update');
  });
  test('dedupe drops saves of people already saved or repeated, and none actions', () => {
    const a = { kind: 'save' as const, input: { firstName: 'AYŞE', lastName: 'yılmaz', birthDate: '1990-05-01' } };
    const b = { kind: 'save' as const, input: { firstName: 'Can', lastName: 'Demir' } };
    expect(dedupeActions([a, b, b, { kind: 'none' }, { kind: 'used', id: 'x' }], [t()])).toEqual([b, { kind: 'used', id: 'x' }]);
  });
  test('a traveller used on another card is disabled on this one', () => {
    expect([...usedElsewhere(['a', null, 'b'], 0)]).toEqual(['b']);
    expect([...usedElsewhere(['a', null, 'b'], 1)]).toEqual(['a', 'b']);
  });
});

describe('flight cards (D115 types)', () => {
  const typeOf = (birth: string, day: string) => { const a = ageOn(birth, day); return a === null ? null : typeOfAge(a); };
  test('child and infant cards offer only fitting travellers; adult cards everyone', () => {
    const list = [t({ id: 'ad' }), t({ id: 'ch', birthDate: '2016-06-01' }), t({ id: 'in', birthDate: '2025-06-01' }), t({ id: 'nb', birthDate: null })];
    expect(travellersForCard(list, 'ADULT', '2026-12-20', typeOf)?.map((x) => x.id)).toEqual(['ad', 'ch', 'in', 'nb']);
    expect(travellersForCard(list, 'CHILD', '2026-12-20', typeOf)?.map((x) => x.id)).toEqual(['ch']);
    expect(travellersForCard(list, 'INFANT', '2026-12-20', typeOf)?.map((x) => x.id)).toEqual(['in']);
    expect(travellersForCard(null, 'CHILD', '2026-12-20', typeOf)).toBeNull();
  });
  test('INTERNAL child card gets name, identity and birth date', () => {
    const card = { firstName: '', lastName: '', identityType: 'TCKN', identityNumber: '', nationality: '', birthDate: '' };
    expect(fillCard(card, t({ birthDate: '2016-06-01' }))).toEqual({ firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN', identityNumber: '10000000146', nationality: '', birthDate: '2016-06-01' });
  });
  test('flight pending actions are keyed by offer and passenger index', () => {
    clearPending();
    setPending(flightPassengerKey('off1', 1), { kind: 'used', id: 't1' });
    expect(takePending([{ vertical: 'FLIGHT', request: { offerId: 'off1', flightPassengers: [{}, {}] } }])).toEqual([{ kind: 'used', id: 't1' }]);
  });
});

describe('pending after-order actions (memory only)', () => {
  beforeEach(() => clearPending());
  test('taken once for the bought bus items', () => {
    const req = { tripId: 'tr1', fromSeq: 1, toSeq: 4, passengers: [{ seatNo: 3 }, { seatNo: 4 }] };
    setPending(busPassengerKey(req, 3), { kind: 'used', id: 't1' });
    setPending(busPassengerKey(req, 4), { kind: 'none' });
    const items = [{ vertical: 'BUS', request: req }, { vertical: 'HOTEL', request: {} }];
    expect(takePending(items)).toEqual([{ kind: 'used', id: 't1' }]);
    expect(takePending(items)).toEqual([]);
  });
});

describe('form and errors', () => {
  test('form rules mirror crm-service', () => {
    expect(travellerFormErrors({ firstName: 'Ayşe', lastName: "O'Brien-Öztürk", birthDate: '1990-05-01', identityType: 'TCKN', identityNumber: '10000000146' }, '2026-12-14')).toEqual({});
    const e = travellerFormErrors({ firstName: 'A1', lastName: '', birthDate: '2026-12-14', identityType: 'PASSPORT', identityNumber: 'AB1', passportCountry: '', passportExpiry: null }, '2026-12-14');
    expect(Object.keys(e).sort()).toEqual(['birthDate', 'firstName', 'identityNumber', 'lastName', 'passportCountry', 'passportExpiry']);
  });
  test('dates GG.AA.YYYY <-> ISO', () => {
    expect(trDateToIso('1.5.1990')).toBe('1990-05-01');
    expect(trDateToIso('31.02.2020')).toBeNull();
    expect(isoToTrDate('1990-05-01')).toBe('01.05.1990');
    expect(isoToTrDate(null)).toBe('');
  });
  test('contract error texts', () => {
    expect(travellerErrorText({ code: 'TRAVELLER_LIMIT' })).toBe(LIMIT_TEXT);
    expect(travellerErrorText({ code: 'TRAVELLER_EXISTS' })).toBe(EXISTS_TEXT);
    expect(travellerErrorText({ code: 'TRAVELLER_INVALID', message: 'T.C. kimlik numarası geçersiz.' })).toBe('T.C. kimlik numarası geçersiz.');
    expect(travellerErrorText(null)).toBe(SAVE_FAILED_TEXT);
    expect(LIMIT_TEXT).toBe('En fazla 20 yolcu kaydedebilirsiniz.');
    expect(EXISTS_TEXT).toBe('Bu yolcu zaten kayıtlı.');
  });
  test('sorted by last use, then name', () => {
    const list = [t({ id: 'a', lastName: 'Arslan' }), t({ id: 'b', lastName: 'Çelik', lastUsedAt: '2026-12-01T10:00:00Z' }), t({ id: 'c', lastName: 'Demir', lastUsedAt: '2026-12-10T10:00:00Z' })];
    expect(sortTravellers(list).map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
  test('the travellers screen needs an account', () => {
    expect(needsLogin('/travellers')).toBe(true);
  });
});
