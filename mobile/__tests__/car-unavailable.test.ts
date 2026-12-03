import { dayMonth, freeWindow, unavailableNote } from '@/features/cars/unavailable';

test('note names the free stretch as dd.MM', () => {
  const booked = { reason: 'FULLY_BOOKED' as const, minDriverAge: null, freeFrom: '2026-12-05T10:00:00', freeUntil: '2026-12-08T10:00:00' };
  expect(unavailableNote(booked)).toBe('Bu tarihlerde dolu. 05.12 - 08.12 arası müsait.');
  expect(unavailableNote({ ...booked, freeFrom: null, freeUntil: null })).toBe('Bu tarihlerde dolu.');
});

test('too young driver note carries the minimum age', () => {
  expect(unavailableNote({ reason: 'DRIVER_TOO_YOUNG', minDriverAge: 25, freeFrom: null, freeUntil: null })).toBe('Sürücü yaşı en az 25 olmalı.');
});

test('free window is the search target, none gives null', () => {
  expect(freeWindow({ freeFrom: '2026-12-05T10:00:00', freeUntil: '2026-12-08T10:00:00' })).toEqual({ pickupAt: '2026-12-05T10:00:00', returnAt: '2026-12-08T10:00:00' });
  expect(freeWindow({ freeFrom: null, freeUntil: null })).toBeNull();
  expect(dayMonth('2026-12-05T10:00:00')).toBe('05.12');
  expect(dayMonth('x')).toBe('');
});
