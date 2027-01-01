import { firstPassengerProblem } from '@/features/flights/passengerGate';

const p = (o: Partial<{ firstName: string; lastName: string; identityNumber: string }> = {}) =>
  ({ firstName: 'Ayşe', lastName: 'Yılmaz', identityType: 'TCKN' as const, identityNumber: '10000000146', nationality: '', ...o });

describe('flight "Sepete ekle" gate', () => {
  it('names the first passenger without a name, then a wrong identity, then a duplicate', () => {
    expect(firstPassengerProblem([p(), p({ lastName: '' })])).toBe('2. yolcu: adı ve soyadı yazın.');
    expect(firstPassengerProblem([p({ identityNumber: '' })])).toMatch(/^1\. yolcu: /);
    expect(firstPassengerProblem([p(), p()])).toMatch(/birden fazla yolcuda/);
    expect(firstPassengerProblem([p()])).toBeNull();
  });
});
