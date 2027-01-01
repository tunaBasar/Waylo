import {
  airlineFromFlightNumber, carrierAgentLines, cartFlightLegs, effectiveFee, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL,
  serviceFeeLabel, serviceFeeTotal,
} from '@/features/flights/serviceFee';

describe('flight service fee (FLIGHT-AGENT 1)', () => {
  it('shows the per passenger line, hidden when off or zero', () => {
    expect(serviceFeeLabel(49)).toBe('Hizmet bedeli (yolcu başına 49,00 TL)');
    expect(serviceFeeLabel(0)).toBeNull();
    expect(effectiveFee({ vertical: 'FLIGHT', amount: 49, currency: 'TRY', enabled: false })).toBe(0);
    expect(effectiveFee({ vertical: 'FLIGHT', amount: 49, currency: 'TRY', enabled: true })).toBe(49);
    expect(effectiveFee(null)).toBe(0);
  });

  it('totals per passenger and leg', () => {
    expect(serviceFeeTotal(49, 3)).toBe(147);
    expect(serviceFeeTotal(49, 2, 2)).toBe(196);
    expect(cartFlightLegs([
      { vertical: 'FLIGHT', request: { flightPassengers: [{}, {}] } },
      { vertical: 'FLIGHT', request: { offerId: 'x' } },
      { vertical: 'BUS', request: { passengers: [{}] } },
    ])).toBe(3);
  });

  it('cancel dialog and total texts', () => {
    expect(SERVICE_FEE_NOT_REFUNDED).toBe('Hizmet bedeli iade edilmez.');
    expect(SERVICE_FEE_TOTAL_LABEL).toBe('Hizmet bedeli dahil toplam');
  });

  it('carrier and agent lines', () => {
    expect(carrierAgentLines('Pegasus')).toEqual(['Bu uçuşu Pegasus gerçekleştirir, Waylo satışa aracılık eder.']);
    expect(carrierAgentLines('British Airways', undefined, 'DUFFEL')).toEqual(['Bu uçuşu British Airways gerçekleştirir. Bileti havayolu düzenler, Waylo satışa aracılık eder.']);
    expect(carrierAgentLines(airlineFromFlightNumber('TK100'))[0]).toBe('Bu uçuşu Türk Hava Yolları gerçekleştirir, Waylo satışa aracılık eder.');
    expect(carrierAgentLines(null)[0]).toBe('Bu uçuşu Havayolu gerçekleştirir, Waylo satışa aracılık eder.');
  });
});

test('cart summary: the first number is the sum of the lines, the fee is contained', () => {
  const { cartSummaryNumbers } = jest.requireActual('@/features/flights/serviceFee');
  expect(cartSummaryNumbers(34463.8, 294)).toEqual({ items: 34757.8, contained: 294 });
  expect(cartSummaryNumbers(1000, 0)).toEqual({ items: 1000, contained: 0 });
});
