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

const hotelGet = hotelsApi.get as jest.Mock;
const branch = carsApi.branch as jest.Mock;
const base = { subtotal: 1, currency: 'TRY', description: 'x' };

describe('withPlaces (D120 best effort)', () => {
  beforeEach(() => jest.resetAllMocks());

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
