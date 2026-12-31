import { readFileSync } from 'fs';
import { join } from 'path';
import { canAnswerOffer, offerTotalKurus, validateGroupForm, formatKurus } from '@/features/group/groupRequest';

describe('group request helpers (DECISIONS-3112 7.2/7.3)', () => {
  it('validates the form like the web', () => {
    const { body, errors } = validateGroupForm({
      organizationKind: 'COMPANY', organizationName: 'Örnek A.Ş.', needs: ['HOTEL'], origin: '', destination: 'Antalya',
      startDate: '2027-05-01', endDate: '2027-05-03', flexibility: 'EXACT', adults: '25', childrenAges: '', wheelchairUsers: '',
      specialNeeds: '', rooms: '13', budget: '', note: '', contactName: 'Ali Veli', contactPhone: '5321112233', contactEmail: 'ali@ornek.com',
    }, '2026-12-31');
    expect(errors).toEqual({});
    expect(body).toMatchObject({ adults: 25, rooms: 13, wheelchairUsers: 0, childrenAges: [] });
  });

  it('totals and answer rule', () => {
    expect(offerTotalKurus([{ description: 'Otel', quantity: '3', unitPrice: '100,10', vatRate: '10' }])).toBe(30030);
    expect(formatKurus(123456789)).toBe('1.234.567,89 TL');
    expect(canAnswerOffer(null)).toBe(false);
  });

  it('stays the twin of the web helper', () => {
    const body = (p: string) => readFileSync(p, 'utf8').replace(/^\/\*\*[\s\S]*?\*\/\n/, '');
    expect(body(join(__dirname, '../src/features/group/groupRequest.ts'))).toBe(body(join(__dirname, '../../frontend/src/lib/group-request.ts')));
  });
});
