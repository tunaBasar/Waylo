import { DEPOSIT_NOTICE, fuelShortText, lateMinutes, lateText, rentalStageLabel } from '@/features/orders/car-return';

// Car return lane 2: same behaviour as the web twin (frontend/test/car-return-lane2.test.mjs).
test('late return hint', () => {
  expect(lateMinutes('2027-03-10T09:00:00Z', '2027-03-10T12:20:00Z')).toBe(200);
  expect(lateMinutes('2027-03-10T09:00:00Z', '2027-03-10T08:00:00Z')).toBeNull();
  expect(lateText(200)).toBe('3 saat 20 dakika geç');
});

test('fuel hint and the customer stage', () => {
  expect(fuelShortText(8, 4)).toBe('Teslimde dolu, dönüşte 1/2.');
  expect(fuelShortText(4, 4)).toBeNull();
  expect(rentalStageLabel({ status: 'CONFIRMED', pickedUpAt: 'x', returnRecorded: false })).toBe('Araçta');
  expect(rentalStageLabel({ status: 'CONFIRMED', pickedUpAt: 'x', returnRecorded: true })).toBe('Tamamlandı');
  expect(DEPOSIT_NOTICE).toContain('Waylo depozitoyu tutmaz');
});
