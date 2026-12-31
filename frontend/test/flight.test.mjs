import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { connStub } from './_conn.mjs';
import { rewireI18n } from './_i18n.mjs';

let sequence = 0;
async function mod() {
  const source = await readFile(new URL('../src/lib/flight.ts', import.meta.url), 'utf8');
  const stripped = (await connStub()) + '\n' + source
    .replace(/import \{[^}]+\} from '\.\/api';\n?/, '')
    .replace(/import \{ DUFFEL_ERROR_MESSAGES \} from '\.\/flight-duffel';\n?/, '')
    .replace(/\.\.\.DUFFEL_ERROR_MESSAGES,/, '')
    .replace(/import \{ PARTY_ERROR_MESSAGES \} from '\.\/flight-party';\n?/, '')
    .replace(/\.\.\.PARTY_ERROR_MESSAGES,/, '')
    .replace(/ADMIN_CANNOT_PURCHASE_MESSAGE/g, "'admin yasak'")
    .replace(/SALES_CLOSED_MESSAGE/g, "'satışa kapalı'");
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(await rewireI18n(outputText)).toString('base64')}#${sequence++}`);
}
const m = await mod();

test('flightErrorMessage maps known codes and falls back', () => {
  assert.match(m.flightErrorMessage('OFFER_EXPIRED', 'x'), /süresi doldu/);
  assert.match(m.flightErrorMessage('SEAT_ALREADY_RESERVED', 'x'), /koltuk/);
  assert.equal(m.flightErrorMessage('SOMETHING_ELSE', 'fallback'), 'fallback');
  assert.equal(m.flightErrorMessage(null, 'fallback'), 'fallback');
});

test('mustSearchAgain only for offer problems', () => {
  for (const c of ['OFFER_EXPIRED', 'INVALID_OFFER', 'FARE_CHANGED']) assert.equal(m.mustSearchAgain(c), true);
  assert.equal(m.mustSearchAgain('SEAT_ALREADY_RESERVED'), false);
  assert.equal(m.mustSearchAgain(undefined), false);
});

test('secondsLeft never negative, handles junk', () => {
  const now = Date.parse('2026-11-02T10:00:00Z');
  assert.equal(m.secondsLeft('2026-11-02T10:05:00Z', now), 300);
  assert.equal(m.secondsLeft('2026-11-02T09:00:00Z', now), 0);
  assert.equal(m.secondsLeft('garbage', now), 0);
});

test('formatCountdown', () => {
  assert.equal(m.formatCountdown(0), '0:00');
  assert.equal(m.formatCountdown(65), '1:05');
  assert.equal(m.formatCountdown(600), '10:00');
  assert.equal(m.formatCountdown(-4), '0:00');
});

test('isValidPassengerName matches backend rule', () => {
  assert.equal(m.isValidPassengerName('Ayşe'), true);
  assert.equal(m.isValidPassengerName("O'Neil-Smith"), true);
  assert.equal(m.isValidPassengerName('Ali Veli'), true);
  assert.equal(m.isValidPassengerName(''), false);
  assert.equal(m.isValidPassengerName('   '), false);
  assert.equal(m.isValidPassengerName('Test1'), false);
  assert.equal(m.isValidPassengerName('<b>'), false);
  assert.equal(m.isValidPassengerName('a'.repeat(81)), false);
});

test('seatsForCabin filters cabin and availability, sorts by row then letter', () => {
  const s = (seatNumber, seatType, available = true) => ({ id: seatNumber, flightNumber: 'TK1', seatNumber, seatType, price: 1, available });
  const out = m.seatsForCabin([s('10A', 'ECONOMY'), s('2B', 'ECONOMY'), s('2A', 'ECONOMY'), s('1A', 'BUSINESS'), s('3C', 'ECONOMY', false)], 'ECONOMY');
  assert.deepEqual(out.map(x => x.seatNumber), ['2A', '2B', '10A']);
});

test('newIdempotencyKey is unique-ish and prefixed', () => {
  const a = m.newIdempotencyKey(), b = m.newIdempotencyKey();
  assert.match(a, /^topup-/);
  assert.notEqual(a, b);
});

test('parseAdults clamps to 1..9, junk and missing mean 1', () => {
  assert.equal(m.parseAdults(null), 1);
  assert.equal(m.parseAdults(undefined), 1);
  assert.equal(m.parseAdults(''), 1);
  assert.equal(m.parseAdults('abc'), 1);
  assert.equal(m.parseAdults('-3'), 1);
  assert.equal(m.parseAdults('0'), 1);
  assert.equal(m.parseAdults('2'), 2);
  assert.equal(m.parseAdults(' 5 '), 5);
  assert.equal(m.parseAdults('9'), 9);
  assert.equal(m.parseAdults('10'), 9);
  assert.equal(m.parseAdults('99'), 9);
  assert.equal(m.parseAdults(3.9), 3);
  assert.equal(m.parseAdults(NaN), 1);
  assert.equal(m.MAX_FLIGHT_ADULTS, 9);
});

test('groupTotalText only for 2+ passengers; flightCartLabel', () => {
  assert.equal(m.groupTotalText(1, 1650, 'TRY'), '');
  const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(3300);
  assert.equal(m.groupTotalText(2, 3300, 'TRY'), `2 yolcu: ${money}`);
  assert.equal(m.flightCartLabel({ flightNumber: 'WD5335', departureAirport: 'IST', arrivalAirport: 'AYT' }, 2), 'WD5335 IST -> AYT, 2 yolcu');
});

test('seatsUpToPrice and seatTakenByOther', () => {
  const seats = [{ seatNumber: '1A', price: 1500 }, { seatNumber: '2A', price: 1650 }, { seatNumber: '3A', price: 1800 }];
  assert.deepEqual(m.seatsUpToPrice(seats, 1650).map(s => s.seatNumber), ['1A', '2A']);
  assert.equal(m.seatTakenByOther(['1A', ''], 1, '1A'), true);
  assert.equal(m.seatTakenByOther(['1A', ''], 0, '1A'), false);
  assert.equal(m.seatTakenByOther(['', ''], 1, '1A'), false);
});

test('group flight error texts', () => {
  assert.equal(m.flightErrorMessage('PASSENGER_COUNT_UNSUPPORTED', 'x'), 'En fazla 9 yolcu seçilebilir.');
  assert.equal(m.flightErrorMessage('DUPLICATE_IDENTITY', 'x'), 'Aynı kimlik numarası birden fazla yolcuda kullanılamaz.');
  assert.equal(m.flightErrorMessage('DUPLICATE_SEAT', 'x'), 'Aynı koltuk iki yolcuya seçilemez.');
  assert.equal(m.flightErrorMessage('NO_SEAT_AVAILABLE', 'x'), 'Bu kabinde yeterli boş koltuk kalmadı.');
});
test('flightErrorMessage: a connection problem reads the sentence of api.ts, business codes stay first, plain codes still work (PERSONA-FIXES 14.2)', () => {
  assert.equal(m.flightErrorMessage({ status: 0, code: 'NETWORK', message: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.' }, 'Yedek.'), 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
  assert.equal(m.flightErrorMessage({ status: 0, code: 'TIMEOUT', message: 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.' }, 'Yedek.'), 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.');
  assert.match(m.flightErrorMessage({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.' }, 'Yedek.'), /Servis şu an yanıt vermiyor/);
  assert.notEqual(m.flightErrorMessage({ status: 409, code: 'OFFER_EXPIRED', message: 'x' }, 'Yedek.'), 'Yedek.');
  assert.equal(m.flightErrorMessage('OFFER_EXPIRED', 'Yedek.'), m.flightErrorMessage({ status: 409, code: 'OFFER_EXPIRED', message: 'x' }, 'Yedek.'));
  assert.equal(m.flightErrorMessage({ status: 500, code: 'UNKNOWN', message: 'x' }, 'Yedek.'), 'Yedek.');
  assert.equal(m.flightErrorMessage(null, 'Yedek.'), 'Yedek.');
});

test('flightErrorMessage: SERVICE_UNAVAILABLE with an English message reads the Turkish sentence', () => {
  assert.equal(m.flightErrorMessage({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Order service returned HTTP 500' }, 'Yedek.'),
    'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.');
});
