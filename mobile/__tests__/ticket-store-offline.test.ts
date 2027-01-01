// y10-3 (01.01.2027): a confirmed bus order seen only in the list opens offline (list -> order screen, restart, notification).
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); },
  deleteItemAsync: async (k: string) => { mockStore.delete(k); },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockStore.set(k, v); },
  removeItem: async (k: string) => { mockStore.delete(k); },
}));
let mockOnline = true;
const mockOfflineError = () => { const { ApiError } = jest.requireActual('../src/api/client'); return new ApiError('offline', 0, 'NETWORK'); };
jest.mock('../src/features/orders/api', () => ({
  ordersApi: {
    vouchers: async () => { if (!mockOnline) throw mockOfflineError(); return [{ voucherId: 'v1', payload: 'WAYLO1:abc', shortCode: '6J2P-THRC', status: 'ACTIVE' }]; },
    get: async () => { if (!mockOnline) throw mockOfflineError(); throw new Error('not used'); },
    busPlates: async () => { if (!mockOnline) throw mockOfflineError(); return [{ orderItemId: 'eea67452-i', plate: '34 ABC 123', readAt: '2027-01-14T09:00:00Z' }]; },
  },
}));

import { clearTickets, loadPlatesOrTicket, loadOrderOrTicket, loadVouchersOrTicket, saveTicketsFromList, toSaveFromList } from '../src/features/orders/ticketStore';

const NOW = Date.parse('2027-01-01T12:03:00+03:00');
const bus = (id: string, status: string, pickupAt: string) => ({
  id, status, totalAmount: 800, currency: 'TRY',
  items: [{ id: `${id}-i`, vertical: 'BUS', pickupAt, returnAt: null, bus: { passengers: [{ firstName: 'Berk', seatNo: 25 }] } }],
}) as never;

describe('offline ticket from the list', () => {
  beforeEach(() => { mockStore.clear(); mockOnline = true; });

  it('saves confirmed orders of the next 30 days only', () => {
    const list = [bus('a', 'CONFIRMED', '2027-01-15T08:00:00'), bus('b', 'PENDING', '2027-01-15T08:00:00'),
      bus('c', 'CONFIRMED', '2027-03-15T08:00:00'), bus('d', 'CONFIRMED', '2026-12-20T08:00:00')];
    expect(toSaveFromList(list, NOW).map((o: { id: string }) => o.id)).toEqual(['a']);
  });

  it('opens offline with code and seat although the order screen was never opened, and goes at sign-out', async () => {
    await saveTicketsFromList([bus('eea67452', 'CONFIRMED', '2027-01-15T08:00:00')], NOW);
    mockOnline = false;
    const o = await loadOrderOrTicket('eea67452');
    expect(o.savedAt).toBeTruthy();
    expect(JSON.stringify(o)).toContain('"seatNo":25');
    const v = await loadVouchersOrTicket('eea67452');
    expect(v[0].payload).toBe('WAYLO1:abc');
    await clearTickets();
    await expect(loadOrderOrTicket('eea67452')).rejects.toBeTruthy();
  });

  it('keeps the last plate read with its time for the offline ticket', async () => {
    await saveTicketsFromList([bus('eea67452', 'CONFIRMED', '2027-01-15T08:00:00')], NOW);
    expect((await loadPlatesOrTicket('eea67452')).saved).toBe(false);
    mockOnline = false;
    const r = await loadPlatesOrTicket('eea67452');
    expect(r.saved).toBe(true);
    expect(r.plates[0].plate).toBe('34 ABC 123');
  });
});
