import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

// DECISIONS-3112-CONTRACT 9.3: the flight helpers speak English with `t` and keep their Turkish output without it.
const { translate } = await loadLib('i18n.ts');
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
const t = (s, v) => translate(en, 'en', s, v);
const duffel = await loadLib('flight-duffel.ts');
const party = await loadLib('flight-party.ts');
const travel = await loadLib('travel-time.ts');
const fares = await loadLib('flight-fares.ts');

test('durations, stops and baggage', () => {
  assert.equal(duffel.minutesText(80), '1 sa 20 dk');
  assert.equal(duffel.minutesText(80, t), '1 h 20 min');
  assert.equal(travel.durationText(45, t), '45 min');
  const segs = [{ arrivalAirport: 'IST', arrivalTime: '2026-12-01T10:00:00Z', departureTime: '2026-12-01T08:00:00Z' },
    { arrivalAirport: 'LHR', departureTime: '2026-12-01T11:20:00Z', arrivalTime: '2026-12-01T14:00:00Z' }];
  assert.equal(duffel.stopsText(segs), '1 aktarma (IST, 1 sa 20 dk)');
  assert.equal(duffel.stopsText(segs, t), '1 stop (IST, 1 h 20 min)');
  assert.equal(duffel.baggageText({ carryOn: 1, checked: 2 }, t), 'Cabin bag · 2 checked bags');
  assert.equal(duffel.baggageText({ carryOn: 0, checked: 1 }, t), 'Checked bag');
  assert.equal(travel.orderTravelText('2026-12-01T18:00:00Z', '2026-12-01T22:30:00Z', 'flight', t), 'Arrives 01:30 (next day) · 4 h 30 min · Direct');
  assert.equal(travel.orderTravelText('2026-12-01T18:00:00Z', '2026-12-01T22:30:00Z', 'flight'), 'Varış 01:30 (ertesi gün) · 4 sa 30 dk · Aktarmasız');
});

test('party lines in singular and plural', () => {
  assert.equal(party.partyText({ adults: 1, children: 1, infants: 2 }, t), '1 adult, 1 child, 2 infants');
  assert.equal(party.partyText({ adults: 2, children: 0, infants: 0 }), '2 yetişkin');
  assert.equal(party.typedPassengerTitle(2, 'CHILD', 9, t), 'Passenger 3 · Child (9 years old)');
  assert.equal(party.typedPassengerTitle(2, 'CHILD', 9), '3. yolcu · Çocuk (9 yaş)');
});

test('fare strip in English uses English day names', () => {
  const [chip] = fares.fareChips([{ date: '2026-12-07', minPrice: 1250, currency: 'TRY' }], '2026-12-07', undefined, 0, t, 'en-GB');
  assert.equal(chip.label, 'Monday 7 December, lowest 1,250 TL');
  const [tr] = fares.fareChips([{ date: '2026-12-07', minPrice: 1250, currency: 'TRY' }], '2026-12-07');
  assert.equal(tr.label, 'Pazartesi 7 Aralık, en düşük 1.250 TL');
});
