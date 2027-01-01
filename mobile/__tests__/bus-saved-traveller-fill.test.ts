import { fillCard, type Traveller } from '../src/features/travellers/helpers';
import { newPassenger } from '../src/features/bus/seats';

// z8 #6: a saved traveller fills name, birth date and T.C. number of a new bus passenger (gender stays the seat's)
describe('bus card from a saved traveller', () => {
  it('brings birth date and identity number along', () => {
    const t: Traveller = { id: 't1', firstName: 'Kaan', lastName: 'Yılmaz', gender: 'MALE', birthDate: '2009-05-01', nationality: 'TR',
      identityType: 'TCKN', identityNumber: '10000000146' } as Traveller;
    const patch = fillCard(newPassenger(1, 'FEMALE'), t, ['gender']);
    expect(patch).toMatchObject({ firstName: 'Kaan', lastName: 'Yılmaz', birthDate: '2009-05-01', identityType: 'TCKN', identityNumber: '10000000146' });
    expect(patch).not.toHaveProperty('gender');
  });
});
