import { flightNumbersText } from '@/features/flights/numbers';

test('a connecting flight names every flight number and the stop', () => {
  expect(flightNumbersText({ flightNumber: 'PC2685', segments: [{ flightNumber: 'PC2685', arrivalAirport: 'SAW' }, { flightNumber: 'PC2014', arrivalAirport: 'AYT' }] })).toBe('PC2685 + PC2014, SAW aktarmalı');
  expect(flightNumbersText({ flightNumber: 'PC2685', segments: null })).toBe('PC2685');
});
