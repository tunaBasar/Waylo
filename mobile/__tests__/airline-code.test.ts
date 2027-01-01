import { airlineCodeOf } from '@/features/flights/airlineCode';

test('a logo that cannot load is replaced by the airline code', () => {
  expect(airlineCodeOf({ flightNumber: 'OS0222', segments: [{ carrierIata: 'lh' }] })).toBe('LH');
  expect(airlineCodeOf({ flightNumber: 'PC2685', segments: null })).toBe('PC');
  expect(airlineCodeOf({ flightNumber: '', segments: [] })).toBeNull();
});
