import { readFileSync } from 'fs';
import { join } from 'path';
import { clockDative, dependentItems, dependentText, isCompanyCancel, searchAction } from '@/features/orders/companyCancelHelp';

/** COMPANY-CANCEL-HELP-CONTRACT (D139): app twin of frontend/test/company-cancel-help.test.mjs. */
const bus = {
  id: 'b', vertical: 'BUS', description: 'Ankara - İzmir, 20.01.2027 21:30, koltuk 11, 12', cancelOutcome: 'REFUND', cancelledBy: 'SELLER',
  returnAt: '2027-01-21T06:30:00',
};
const hotel = {
  id: 'h', vertical: 'HOTEL', description: 'Ova Butik Otel · Standart · 21.01.2027-22.01.2027, 1 gece, 1 oda',
  checkIn: '2027-01-21', checkOut: '2027-01-22', freeCancellationUntil: '2027-01-18T20:59:00Z',
};

describe('company cancel help (app twin)', () => {
  it('is the same code as the web helper', () => {
    const body = (p: string) => readFileSync(p, 'utf8').split('\n').slice(5).join('\n');
    expect(body(join(__dirname, '../src/features/orders/companyCancelHelp.ts')))
      .toBe(body(join(__dirname, '../../frontend/src/lib/company-cancel-help.ts')));
  });
  it('offers the bus search and names the hotel with its free cancellation time', () => {
    expect(isCompanyCancel(bus)).toBe(true);
    expect(searchAction(bus)?.params).toEqual({ from: 'Ankara', to: 'İzmir', date: '2027-01-20', adults: '2' });
    expect(dependentItems([bus, hotel], bus, { h: 'İzmir' }).map((i) => i.id)).toEqual(['h']);
    expect(dependentText(hotel, new Date('2027-01-10T00:00:00Z'))).toBe("Ova Butik Otel, 21-22 Ocak hâlâ geçerli. 18 Ocak 23.59'a kadar ücretsiz iptal edebilirsiniz.");
    expect(clockDative('12.00')).toBe("'ye");
  });
});

describe('#078ba4bc app twin', () => {
  it('keeps the box for an order the company cancelled completely', () => {
    const { helpBoxGone } = jest.requireActual('../src/features/orders/companyCancelHelp');
    const bus = { id: 'b', vertical: 'BUS', description: 'Ankara - İstanbul', cancelOutcome: 'REFUND', cancelledBy: 'SELLER' };
    expect(helpBoxGone([bus])).toBe(false);
    expect(helpBoxGone([bus, { id: 'h', vertical: 'HOTEL', description: 'Otel', cancelOutcome: 'REFUND', cancelledBy: 'CUSTOMER' }])).toBe(true);
  });
});
