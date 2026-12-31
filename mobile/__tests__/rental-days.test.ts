import { extraDayNote, rentalDays } from '@/features/cars/rentalDays';

// PERSONA-FIXES 8.8: started 24-hour blocks (CAR-RENTAL-CONTRACT ceil(minutes / 1440)).
const at = (d: number, h: number, m = 0) => new Date(2027, 0, d, h, m);

test('exactly 24 hours is one day, no note', () => {
  expect(rentalDays(at(25, 9, 30), at(26, 9, 30))).toBe(1);
  expect(extraDayNote(at(25, 9, 30), at(26, 9, 30))).toBeNull();
});

test('one minute over starts the next day', () => {
  expect(rentalDays(at(25, 9, 30), at(26, 9, 31))).toBe(2);
  expect(extraDayNote(at(25, 9, 30), at(26, 9, 31))).toBe('2 gün ücretlenir. 26.01 saat 09:30 veya öncesinde bırakırsanız 1 gün ödersiniz.');
});

test('5 days and 2.5 hours is 6 days (the family case)', () => {
  expect(rentalDays(at(25, 9, 30), at(30, 12, 0))).toBe(6);
  expect(extraDayNote(at(25, 9, 30), at(30, 12, 0))).toBe('6 gün ücretlenir. 30.01 saat 09:30 veya öncesinde bırakırsanız 5 gün ödersiniz.');
});

test('same day is one day, no note', () => {
  expect(rentalDays(at(25, 9, 30), at(25, 18, 0))).toBe(1);
  expect(extraDayNote(at(25, 9, 30), at(25, 18, 0))).toBeNull();
});
