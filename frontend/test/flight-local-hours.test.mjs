// i6 (hog 01.01): a flight shows the hours of its airports (departureLocal/arrivalLocal from the server), on every device zone.
// Hours written by hand from the timetables: Köln is UTC+1 in February, London UTC+0, Türkiye UTC+3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const load = async (file) => {
  const src = await readFile(new URL(file, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
};
const time = await load('../src/lib/flight-time.ts');
const travel = await load('../src/lib/travel-time.ts');

const cgnAyt = { departureTime: '2027-02-05T22:55:00Z', arrivalTime: '2027-02-06T02:35:00Z', departureLocal: '2027-02-05T23:55:00', arrivalLocal: '2027-02-06T05:35:00' };
const istLhr = { departureTime: '2027-02-06T05:00:00Z', arrivalTime: '2027-02-06T09:50:00Z', departureLocal: '2027-02-06T08:00:00', arrivalLocal: '2027-02-06T09:50:00' };
const istAyt = { departureTime: '2027-02-06T20:55:00Z', arrivalTime: '2027-02-06T22:20:00Z', departureLocal: '2027-02-06T23:55:00', arrivalLocal: '2027-02-07T01:20:00' };

for (const zone of ['Europe/Istanbul', 'Europe/Berlin', 'America/New_York']) {
  test(`airport hours on a device in ${zone}`, () => {
    process.env.TZ = zone;
    const row = (o) => [time.flightClock(time.depOf(o)), time.flightClock(time.arrOf(o)), travel.arrivalDayOffset(time.depOf(o), time.arrOf(o))];
    assert.deepEqual(row(cgnAyt), ['23:55', '05:35', 1]);
    assert.deepEqual(row(istLhr), ['08:00', '09:50', 0]);
    assert.deepEqual(row(istAyt), ['23:55', '01:20', 1]);
    // the flight leaves Köln on 5 Feb: it belongs to a 5 Feb search, not to 6 Feb as the Turkish clock (01:55) would say
    assert.equal(time.flightWallClock(time.depOf(cgnAyt)).day, '2027-02-05');
    // durations stay on the instants
    assert.equal(travel.travelMinutes(cgnAyt.departureTime, cgnAyt.arrivalTime), 220);
  });
}

test('without local hours the instant is read in Turkish time, never in UTC', () => {
  process.env.TZ = 'Europe/Berlin';
  const old = { departureTime: istAyt.departureTime, arrivalTime: istAyt.arrivalTime };
  assert.equal(time.flightClock(time.depOf(old)), '23:55');
  assert.equal(time.flightClock(time.arrOf(old)), '01:20');
});
