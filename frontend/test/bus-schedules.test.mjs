import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { connStub } from './_conn.mjs';

let sequence = 0;
const panelErrors = (await readFile(new URL('../src/lib/panel-errors.ts', import.meta.url), 'utf8')).replace(/^export /gm, '');
async function mod() {
  const source = await readFile(new URL('../src/lib/bus.ts', import.meta.url), 'utf8');
  const stub = "class ApiError extends Error { constructor(m, s, c) { super(m); this.status = s; this.code = c; } }\nconst api = {};\nconst SALES_CLOSED_MESSAGE = 'closed';\nexport { ApiError };\n";
  const stripped = (await connStub()) + '\n' + stub + source.replace(/import \{[^}]+\} from '\.\/api';\n?/, '').replace(/import \{ friendlyFieldError \} from '\.\/panel-errors';\n?/, panelErrors);
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}

const m = await mod();
const stop = (arrival, departure, an = false, dn = false) =>
  ({ terminalId: 't', arrival, arrivalNextDay: an, departure, departureNextDay: dn });

test('scheduleOffsets: first stop is 0/0, others relative to the departure time', () => {
  const r = m.scheduleOffsets('22:30', [stop('', ''), stop('06:15', '06:15', true, true)]);
  assert.deepEqual(r.map(x => [x.arrivalOffsetMinutes, x.departureOffsetMinutes]), [[0, 0], [465, 465]]);
});

test('scheduleOffsets crossing midnight with +1 gün', () => {
  const r = m.scheduleOffsets('22:30', [stop('', ''), stop('00:30', '00:45', true, true), stop('06:00', '06:00', true, true)]);
  assert.deepEqual(r.map(x => x.arrivalOffsetMinutes), [0, 120, 450]);
  assert.deepEqual(r.map(x => x.departureOffsetMinutes), [0, 135, 450]);
});

test('scheduleOffsets: same day times need no marker, invalid times give null', () => {
  const r = m.scheduleOffsets('08:00', [stop('', ''), stop('12:00', '12:10'), stop('14:00', '14:00')]);
  assert.deepEqual(r.map(x => x.arrivalOffsetMinutes), [0, 240, 360]);
  assert.equal(m.scheduleOffsets('08:00', [stop('', ''), stop('', '')]), null);
  assert.equal(m.scheduleOffsets('25:00', [stop('', ''), stop('10:00', '10:00')]), null);
  assert.equal(m.scheduleOffsets('', [stop('', '')]), null);
});

test('weekdayLabel uses week order and short Turkish names', () => {
  assert.equal(m.weekdayLabel(['SUNDAY', 'MONDAY', 'FRIDAY']), 'Pzt Cum Paz');
  assert.equal(m.weekdayLabel([]), '');
  assert.equal(m.weekdayLabel(['MONDAY', 'MONDAY', 'NOPE']), 'Pzt');
});

test('schedule error codes map to Turkish text', () => {
  assert.match(m.busErrorMessage(new m.ApiError('m', 422, 'SCHEDULE_CODE_TAKEN'), 'f'), /plan kodu/i);
  assert.match(m.busErrorMessage(new m.ApiError('m', 422, 'INVALID_SCHEDULE'), 'f'), /geçersiz/i);
});

test('sortTripsForPartner: next departure first, then cancelled/past newest first, input untouched', () => {
  const trip = (id, status, departureAt) => ({ id, status, stops: [{ departureAt }] });
  const trips = [
    trip('far', 'PUBLISHED', '2026-12-26T22:30:00'),
    trip('past', 'PUBLISHED', '2026-11-20T22:30:00'),
    trip('next', 'PUBLISHED', '2026-11-27T22:30:00'),
    trip('cancelled', 'CANCELLED', '2026-11-28T22:30:00'),
    trip('soon', 'PUBLISHED', '2026-11-28T22:30:00'),
  ];
  const copy = JSON.stringify(trips);
  const got = m.sortTripsForPartner(trips, '2026-11-27T11:00:00').map(t => t.id);
  assert.deepEqual(got, ['next', 'soon', 'far', 'cancelled', 'past']);
  assert.equal(JSON.stringify(trips), copy);
});

test('istanbulNowLocal: UTC+3 wall time without offset', () => {
  assert.equal(m.istanbulNowLocal(Date.parse('2026-11-27T21:30:00Z')), '2026-11-28T00:30:00');
});

test('last stop has no departure: the payload repeats the arrival (4.2)', () => {
  const r = m.scheduleOffsets('22:30', [stop('', ''), stop('06:00', '', true, false)]);
  assert.equal(r[1].arrivalOffsetMinutes, 450);
  assert.equal(r[1].departureOffsetMinutes, 450);
});

test('scheduleClockErrors: a time before the previous one is refused next to its field (4.2)', () => {
  const bad = m.scheduleClockErrors('22:30', [stop('', ''), stop('00:30', '00:40', false, false), stop('06:00', '', true, false)]);
  assert.equal(bad[1].arrival, m.CLOCK_ORDER_MESSAGE);
  assert.match(bad[1].arrival, /\+1 gün/);
  const ok = m.scheduleClockErrors('22:30', [stop('', ''), stop('00:30', '00:40', true, true), stop('06:00', '', true, false)]);
  assert.ok(ok.every(e => e.arrival === null && e.departure === null));
  // an incomplete form is judged only where times exist
  const partial = m.scheduleClockErrors('22:30', [stop('', ''), stop('', ''), stop('06:00', '', false, false)]);
  assert.equal(partial[2].arrival, m.CLOCK_ORDER_MESSAGE);
});

test('busErrorMessage never shows a server field name (4.2)', () => {
  const e = msg => new m.ApiError(msg, 400, null);
  assert.equal(m.busErrorMessage(e('stops[2].departureOffsetMinutes: must be greater than or equal to 0'), 'f'), '3. durak: saatleri kontrol edin.');
  assert.equal(m.busErrorMessage(e('plateNumber: invalid plate'), 'f'), 'Plaka: invalid plate');
  assert.equal(m.busErrorMessage(e('somethingElse: bad value'), 'f'), 'bad value');
  assert.equal(m.busErrorMessage(e('Bus is not active'), 'f'), 'Otobüs pasif, önce etkinleştirin.');
});

test('panel trip lists: +1 on the next day, grouped by day, 14 day default range (4.3)', () => {
  assert.equal(m.stopClockWithDay('2026-12-09T00:30:00', '2026-12-08T22:00:00'), '00:30 +1');
  assert.equal(m.stopClockWithDay('2026-12-08T23:30:00', '2026-12-08T22:00:00'), '23:30');
  assert.deepEqual(m.defaultTripRange('2026-12-31T05:00:00'), { from: '2026-12-31', to: '2027-01-13' });
  const t = (id, dep) => ({ id, stops: [{ departureAt: dep }] });
  const trips = [t('a', '2026-12-31T08:00:00'), t('b', '2026-12-31T20:00:00'), t('c', '2027-01-02T08:00:00'), t('d', '2027-02-01T08:00:00')];
  const inRange = m.filterTripsByRange(trips, '2026-12-31', '2027-01-13');
  assert.deepEqual(inRange.map(x => x.id), ['a', 'b', 'c']);
  const groups = m.groupTripsByDay(inRange);
  assert.deepEqual(groups.map(g => [g.day, g.trips.length]), [['2026-12-31', 2], ['2027-01-02', 1]]);
  assert.equal(m.formatTripDay('2027-01-02'), '02.01.2027');
});

test('missingBusDocumentsText shows Bilinmiyor for an unknown code (4.4)', () => {
  assert.ok(!m.missingBusDocumentsText(['NOPE']).includes('NOPE'));
  assert.match(m.missingBusDocumentsText(['NOPE']), /Bilinmiyor/);
});
test('trip list: a stop in between shows arrival and departure, the last its arrival', () => {
  const t = m.tripStopsText([
    { city: 'Ankara', arrivalAt: '2027-01-02T08:00:00', departureAt: '2027-01-02T08:00:00' },
    { city: 'Bolu', arrivalAt: '2027-01-02T10:10:00', departureAt: '2027-01-02T10:25:00' },
    { city: 'İstanbul', arrivalAt: '2027-01-02T13:30:00', departureAt: '2027-01-02T13:30:00' },
  ]);
  assert.match(t, /^Ankara 08:00 > Bolu var\. 10:10, kalk\. 10:25 > İstanbul var\. 13:30$/);
});
