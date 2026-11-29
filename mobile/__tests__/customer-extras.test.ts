import { countryLabel } from '@/features/places/country';
import { fieldValue, passengerPrefill } from '@/features/auth/prefill';

describe('countryLabel', () => {
  it('shows Türkiye for its variants', () => {
    for (const v of ['Turkey', 'TR', 'tr', 'Türkiye', 'Turkiye', ' TURKEY ']) expect(countryLabel(v)).toBe('Türkiye');
  });
  it('leaves others unchanged', () => {
    expect(countryLabel('Germany')).toBe('Germany');
    expect(countryLabel(null)).toBe('');
  });
});

describe('passengerPrefill', () => {
  it('uses profile names', () => {
    expect(passengerPrefill({ firstName: ' Ayşe ', lastName: 'Yılmaz' })).toEqual({ first: 'Ayşe', last: 'Yılmaz', full: 'Ayşe Yılmaz' });
  });
  it('is empty for guests', () => {
    expect(passengerPrefill(null)).toEqual({ first: '', last: '', full: '' });
  });
  it('never overwrites typed text', () => {
    expect(fieldValue(null, 'Ayşe')).toBe('Ayşe');
    expect(fieldValue('Can', 'Ayşe')).toBe('Can');
    expect(fieldValue('', 'Ayşe')).toBe('');
  });
});
