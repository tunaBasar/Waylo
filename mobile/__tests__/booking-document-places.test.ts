import { withPlaces } from '@/features/orders/BookingDocumentButton';
import { hotelsApi } from '@/features/hotels/api';
import { carsApi } from '@/features/cars/api';

jest.mock('expo-print', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('qrcode', () => ({ create: jest.fn() }));
jest.mock('@/features/orders/api', () => ({ ordersApi: {} }));
jest.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('@/features/orders/OrderPackageTag', () => ({ loadPackageTitle: jest.fn(), packageIdOf: jest.fn() }));
jest.mock('@/features/hotels/api', () => ({ hotelsApi: { get: jest.fn() } }));
jest.mock('@/features/cars/api', () => ({ carsApi: { branch: jest.fn() } }));
jest.mock('@/features/bus/api', () => ({ busApi: { eTicket: jest.fn() } }));
jest.mock('@/features/orders/guestArrival', () => ({ arrivalFacts: () => Promise.reject(new Error('none')), arrivalLinesLite: () => [] }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const eTicket = (require('@/features/bus/api').busApi.eTicket) as jest.Mock;

const hotelGet = hotelsApi.get as jest.Mock;
const branch = carsApi.branch as jest.Mock;
const base = { subtotal: 1, currency: 'TRY', description: 'x' };

describe('withPlaces (D120 best effort)', () => {
  beforeEach(() => jest.resetAllMocks());

  it('PERSONA-FIXES 9.3: a bus item lists every passenger with seat and booking code, a failed e-ticket leaves them out', async () => {
    eTicket.mockResolvedValue({ pnr: 'AB12', booking: { tickets: [
      { seatNo: 12, passengerName: 'Ayşe Kaya', status: 'CONFIRMED' }, { seatNo: 11, passengerName: 'Mehmet Kaya', status: 'CONFIRMED' }] } });
    const [b] = await withPlaces([{ ...base, id: '3', vertical: 'BUS', fulfillmentRef: 'bk1' }] as never);
    expect(eTicket).toHaveBeenCalledWith('bk1');
    expect(b.bus?.pnr).toBe('AB12');
    expect(b.bus?.passengers?.map((p) => `${p.firstName} ${p.seats?.join(',')}`)).toEqual(['Mehmet Kaya 11', 'Ayşe Kaya 12']);
    eTicket.mockRejectedValue(new Error('500'));
    const [c] = await withPlaces([{ ...base, id: '3', vertical: 'BUS', fulfillmentRef: 'bk1' }] as never);
    expect(c.bus).toBeNull();
  });

  it('adds hotel and branch facts', async () => {
    hotelGet.mockResolvedValue({ name: 'Otel A', address: 'Cd. 1', city: 'Antalya', id: 'h' });
    branch.mockImplementation(async (id: string) => ({ id, name: `Sube ${id}`, address: `Adres ${id}`, city: 'x' }));
    const [h, c] = await withPlaces([
      { ...base, id: '1', vertical: 'HOTEL', hotelId: 'h' },
      { ...base, id: '2', vertical: 'CAR', pickupBranchId: 'p', returnBranchId: 'r' },
    ] as never);
    expect(h.hotel).toEqual({ name: 'Otel A', address: 'Cd. 1', city: 'Antalya' });
    expect(c.pickupBranch).toEqual({ name: 'Sube p', address: 'Adres p' });
    expect(c.returnBranch).toEqual({ name: 'Sube r', address: 'Adres r' });
  });

  it('a failed fetch only leaves its facts out and never throws', async () => {
    hotelGet.mockRejectedValue(new Error('500'));
    branch.mockImplementation(async (id: string) => {
      if (id === 'r') throw new Error('404');
      return { id, name: 'Sube p', address: 'Adres p', city: 'x' };
    });
    const [h, c] = await withPlaces([
      { ...base, id: '1', vertical: 'HOTEL', hotelId: 'h' },
      { ...base, id: '2', vertical: 'CAR', pickupBranchId: 'p', returnBranchId: 'r' },
    ] as never);
    expect(h.hotel).toBeNull();
    expect(c.pickupBranch).toEqual({ name: 'Sube p', address: 'Adres p' });
    expect(c.returnBranch).toBeNull();
  });

  it('an old order without ids makes no call', async () => {
    const items = [{ ...base, id: '1', vertical: 'HOTEL' }, { ...base, id: '2', vertical: 'CAR' }];
    const out = await withPlaces(items as never);
    expect(out).toEqual(items);
    expect(hotelGet).not.toHaveBeenCalled();
    expect(branch).not.toHaveBeenCalled();
  });
});
