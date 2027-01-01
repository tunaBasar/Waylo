import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/flight-duffel.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const h = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const seg = (from, to, dep, arr) => ({ flightNumber: 'ZZ1', departureAirport: from, arrivalAirport: to, departureTime: dep, arrivalTime: arr });

test('names are transliterated to Latin capitals', () => {
  assert.equal(h.transliterateName('Çağlar'), 'CAGLAR');
  assert.equal(h.transliterateName('Öztürk'), 'OZTURK');
  assert.equal(h.transliterateName('ığdır şükrü İnan'), 'IGDIR SUKRU INAN');
  assert.equal(h.transliterateName('  Jean-Luc  O\'Neil '), "JEAN-LUC O'NEIL");
  assert.equal(h.ticketNameText('Çağlar', 'Öztürk'), 'Bilette görünecek ad: CAGLAR OZTURK');
  assert.equal(h.ticketNameText('', ''), '');
});

test('stops text: direct, one stop, two stops', () => {
  assert.equal(h.stopsText(undefined), 'Aktarmasız');
  assert.equal(h.stopsText([seg('IST', 'LHR', '2026-12-20T08:00:00Z', '2026-12-20T11:00:00Z')]), 'Aktarmasız');
  const one = [seg('AYT', 'IST', '2026-12-20T08:00:00Z', '2026-12-20T09:30:00Z'), seg('IST', 'LHR', '2026-12-20T10:50:00Z', '2026-12-20T14:00:00Z')];
  assert.equal(h.stopsText(one), '1 aktarma (IST, 1 sa 20 dk)');
  const two = [...one, seg('LHR', 'JFK', '2026-12-20T16:00:00Z', '2026-12-20T20:00:00Z')];
  assert.equal(h.stopsText(two), '2 aktarma (IST, 1 sa 20 dk · LHR, 2 sa)');
});

test('minutes and total duration', () => {
  assert.equal(h.minutesText(45), '45 dk');
  assert.equal(h.minutesText(120), '2 sa');
  assert.equal(h.minutesText(80), '1 sa 20 dk');
  assert.equal(h.totalDurationText({ durationMinutes: 215, departureTime: 'x', arrivalTime: 'y' }), '3 sa 35 dk');
  assert.equal(h.totalDurationText({ departureTime: '2026-12-20T08:00:00Z', arrivalTime: '2026-12-20T09:05:00Z' }), '1 sa 5 dk');
});

test('baggage text', () => {
  assert.equal(h.baggageText(null), null);
  assert.equal(h.baggageText({ carryOn: null, checked: null }), null);
  assert.equal(h.baggageText({ carryOn: 1, checked: 0 }), 'Kabin bagajı');
  assert.equal(h.baggageText({ carryOn: 1, checked: 1 }), 'Kabin bagajı · Kayıtlı bagaj');
  assert.equal(h.baggageText({ carryOn: 0, checked: 2 }), '2 kayıtlı bagaj');
  assert.equal(h.baggageText({ carryOn: 0, checked: 0 }), 'Bagaj dahil değil');
});

test('refund and change condition texts', () => {
  assert.equal(h.refundText({ allowed: true, penaltyTry: 1250 }), 'İade edilebilir, havayolu kuralına göre ceza en çok 1.250,00 TL. Kesin iade tutarını iptal ekranı havayolundan alır.');
  assert.equal(h.refundText({ allowed: true, penaltyTry: 0 }), 'İade edilebilir');
  assert.equal(h.refundText({ allowed: false, penaltyTry: null }), 'İade edilemez');
  assert.equal(h.refundText(null), null);
  assert.equal(h.changeText({ allowed: true, penaltyTry: 500 }), 'Değişiklik yapılabilir (ceza 500,00 TL)');
  assert.equal(h.changeText({ allowed: false, penaltyTry: null }), 'Değişiklik yapılamaz');
});

test('fx note', () => {
  assert.equal(
    h.fxNote({ supplierCurrency: 'USD', supplierTotal: 102.4, fxRate: 51.0468, fxDate: '2026-12-08' }),
    'Fiyat 102,40 USD üzerinden TCMB döviz satış kuru (51,0468, 08.12.2026) ile hesaplandı.');
  assert.equal(h.fxNote({ supplierCurrency: 'TRY', supplierTotal: 5, fxRate: 1, fxDate: '2026-12-08' }), null);
  assert.equal(h.fxNote({}), null);
});

test('age rule is 18 on the departure day', () => {
  assert.equal(h.ageOn('2008-12-21', '2026-12-20'), 17);
  assert.equal(h.ageOn('2008-12-20', '2026-12-20'), 18);
  assert.equal(h.birthDateError('2008-12-21', '2026-12-20'), 'Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin.');
  assert.equal(h.birthDateError('1990-05-01', '2026-12-20'), null);
  assert.equal(h.AGE_UNSUPPORTED_TEXT, 'Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin.');
  assert.equal(h.DUFFEL_ERROR_MESSAGES.PASSENGER_AGE_UNSUPPORTED, h.AGE_UNSUPPORTED_TEXT);
  assert.equal(h.birthDateError('', '2026-12-20'), 'Doğum tarihini girin.');
});

test('phone is normalised to E.164', () => {
  assert.equal(h.normalizePhone('+90 532 111 22 33'), '+905321112233');
  assert.equal(h.normalizePhone('0532 111 22 33'), '+905321112233');
  assert.equal(h.normalizePhone('5321112233'), '+905321112233');
  assert.equal(h.normalizePhone('0044 20 7946 0958'), '+442079460958');
  assert.equal(h.normalizePhone('+90 '), null);
  assert.equal(h.normalizePhone('12'), null);
});

test('passenger validation asks for a passport only when required', () => {
  const ok = { gender: 'FEMALE', birthDate: '1990-05-01', email: 'a@b.co', phone: '+90 532 111 22 33', passportNumber: '', passportCountry: '', passportExpiry: '' };
  const base = ['BIRTH_DATE', 'GENDER', 'EMAIL', 'PHONE'];
  assert.equal(h.duffelPassengerError(ok, '2026-12-20', base), null);
  assert.match(h.duffelPassengerError({ ...ok, gender: '' }, '2026-12-20', base), /Unvan/);
  assert.match(h.duffelPassengerError({ ...ok, email: 'x' }, '2026-12-20', base), /e-posta/);
  assert.match(h.duffelPassengerError({ ...ok, phone: '+90 ' }, '2026-12-20', base), /Telefon/);
  const withPassport = [...base, 'PASSPORT'];
  assert.match(h.duffelPassengerError(ok, '2026-12-20', withPassport), /Pasaport numarası/);
  const pp = { ...ok, passportNumber: 'U1234567', passportCountry: 'tr', passportExpiry: '2026-12-19' };
  assert.match(h.duffelPassengerError(pp, '2026-12-20', withPassport), /son geçerlilik/);
  assert.equal(h.duffelPassengerError({ ...pp, passportExpiry: '2030-01-01' }, '2026-12-20', withPassport), null);
});

test('payload carries passport fields only when required', () => {
  const p = { gender: 'MALE', birthDate: '1990-05-01', email: ' a@b.co ', phone: '0532 111 22 33', passportNumber: 'U1', passportCountry: 'tr', passportExpiry: '2030-01-01' };
  assert.deepEqual(h.duffelPassengerPayload(p, ['EMAIL']), { passengerGender: 'MALE', passengerBirthDate: '1990-05-01', passengerEmail: 'a@b.co', passengerPhone: '+905321112233' });
  assert.equal(h.duffelPassengerPayload(p, ['PASSPORT']).passportCountry, 'TR');
});

test('offer kind and refund quote text', () => {
  assert.equal(h.isDuffelOffer({ offerId: 'DFL.abc.sig', supplier: 'DUFFEL' }), true);
  assert.equal(h.isDuffelOffer({ offerId: 'DFL.abc' }), true);
  assert.equal(h.isDuffelOffer({ offerId: 'INT.1', supplier: 'INTERNAL' }), false);
  assert.equal(h.refundQuoteText({ refundTry: 1000, refundTo: 'balance' }), 'İade tutarı: 1.000,00 TL. Hizmet bedeli iade edilmez.');
  assert.equal(h.refundQuoteText({ refundTry: 0, refundTo: 'airline_credits' }), 'İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.');
  assert.equal(h.DUFFEL_ERROR_MESSAGES.REFUND_QUOTE_EXPIRED, 'İade teklifinin süresi doldu. Tutar yeniden hesaplandı, lütfen tekrar onaylayın.');
});

test('i2: technical stops explain a longer time of the same flight number', () => {
  const s = { ...seg('AYT', 'ESB', '2027-01-05T09:15:00Z', '2027-01-05T15:00:00Z'), technicalStops: ['IST'] };
  assert.equal(h.stopsText([s]), 'Aktarmasız, 1 ara iniş (IST), uçak değişmez');
});
