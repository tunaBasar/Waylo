import { cartItemPeople, orderPeople, perPersonAmount, perPersonText } from '@/features/perPerson';
import * as fs from 'fs';
import * as path from 'path';

describe('i1: per person price next to a group total', () => {
  it('only for two or more, rounded, never replacing the total', () => {
    expect(perPersonAmount(8250, 2)).toBe(4125);
    expect(perPersonAmount(1000, 1)).toBeNull();
    expect(perPersonText(8250, 2, 'TRY')).toMatch(/^kişi başı yaklaşık .*4\.125/);
  });
  it('counts travellers of items, a mixed order gets no line', () => {
    expect(orderPeople([{ vertical: 'HOTEL', adults: 2, childrenCount: 1 }, { vertical: 'BUS', quantity: 3 }])).toBe(3);
    expect(orderPeople([{ vertical: 'HOTEL', adults: 2 }, { vertical: 'BUS', quantity: 3 }])).toBeNull();
    expect(cartItemPeople({ vertical: 'FLIGHT', trip: { party: { adults: 2, children: 1, infants: 0 } } })).toBe(3);
    expect(cartItemPeople({ vertical: 'BUS', request: { passengers: [{}, {}] } })).toBe(2);
    expect(cartItemPeople({ vertical: 'CAR' })).toBeNull();
  });
  it('the web keeps the same file', () => {
    const web = fs.readFileSync(path.join(__dirname, '../../frontend/src/lib/per-person.ts'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '../src/features/perPerson.ts'), 'utf8');
    expect(web).toBe(app);
  });
});
