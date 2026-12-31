import { formatCountdown, secondsLeft } from '@/components/countdown';
import { barItemForRoute, isSearchRoute } from '@/components/bottomBarMap';

const now = Date.parse('2026-11-27T10:00:00Z');
test('formats mm:ss', () => {
  expect(formatCountdown('2026-11-27T10:14:42Z', now)).toBe('14:42');
  expect(formatCountdown('2026-11-27T10:00:09Z', now)).toBe('00:09');
});
test('rounds partial seconds up', () => {
  expect(secondsLeft('2026-11-27T10:00:00.200Z', now)).toBe(1);
  expect(formatCountdown('2026-11-27T10:00:00.200Z', now)).toBe('00:01');
});
test('expired and invalid give null', () => {
  expect(formatCountdown('2026-11-27T09:59:59Z', now)).toBeNull();
  expect(formatCountdown('2026-11-27T10:00:00Z', now)).toBeNull();
  expect(formatCountdown('nope', now)).toBeNull();
  expect(secondsLeft('2026-11-27T09:00:00Z', now)).toBe(0);
});
test('an hour or more reads hours and minutes (PERSONA-FIXES 8.7)', () => {
  expect(formatCountdown('2026-11-27T11:05:00Z', now)).toBe('1 sa 5 dk');
  expect(formatCountdown('2026-11-28T09:58:35Z', now)).toBe('23 sa 58 dk');
  expect(formatCountdown('2026-11-27T10:59:59Z', now)).toBe('59:59');
});
test('bottom bar mapping', () => {
  for (const r of ['flights', 'cars', 'bus']) expect(barItemForRoute(r)).toBe('home');
  expect(barItemForRoute('hotels')).toBe('explore');
  expect(barItemForRoute('orders')).toBe('trips');
  expect(barItemForRoute('profile')).toBe('profile');
  expect(barItemForRoute('favourites')).toBe('favourites');
  expect(barItemForRoute('cart')).toBe('home');
  expect(barItemForRoute('nope')).toBeNull();
  expect(isSearchRoute('orders')).toBe(false);
});
