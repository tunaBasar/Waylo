import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

// i2-aile-3: guests typed once on the hotel page prefill the flight and bus passenger forms (names only).
const p = await loadLib('passenger-prefill.ts');

test('hotel guest names after the account holder, no duplicates, own name skipped', () => {
  const items = [
    { vertical: 'HOTEL', special: { guestNames: [['Mert Kaya', 'Deniz Kaya'], ['Gamze Kaya', 'Ada  Kaya']] } },
    { vertical: 'FLIGHT', special: null },
    { vertical: 'HOTEL', special: { guestNames: [['deniz kaya']] } },
  ];
  assert.deepEqual(p.planGuestNames(items, { firstName: 'Gamze', lastName: 'Kaya' }), [
    { firstName: 'Mert', lastName: 'Kaya' }, { firstName: 'Deniz', lastName: 'Kaya' }, { firstName: 'Ada', lastName: 'Kaya' }]);
  assert.deepEqual(p.planGuestNames(null), []);
});
