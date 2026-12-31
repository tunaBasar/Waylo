import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Orders from '../src/app/(tabs)/orders';
import { ordersApi } from '../src/features/orders/api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError } from '../src/api/client';

const mockPush = jest.fn();
let mockCartItems: unknown[] = [];
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), usePathname: () => '/orders', useFocusEffect: jest.fn(), Stack: { Screen: () => null } }));
jest.mock('expo-secure-store', () => ({}));
// Seyahatlerim (D103) reads the cart for its trip plan card; the screen renders here without the root CartProvider.
jest.mock('../src/features/cart/CartContext', () => ({
  ...jest.requireActual('../src/features/cart/CartContext'),
  useCart: () => ({ items: mockCartItems }),
}));

const hotelItem = {
  id: 'h', vertical: 'HOTEL', label: 'Kaleiçi Pansiyon · Standart Oda', stay: { checkIn: '2026-12-20', checkOut: '2026-12-22' },
  amount: 6000, currency: 'TRY', request: { quoteId: 'q' },
};
const flightItem = { id: 'f1', vertical: 'FLIGHT', label: 'PC2036 IST → AYT, 2 yolcu', amount: 3000, currency: 'TRY', request: {} };

describe('Orders screen', () => {
  afterEach(() => jest.restoreAllMocks());
  beforeEach(() => {
    mockCartItems = [];
    mockPush.mockClear();
    return AsyncStorage.clear();
  });

  it('Seyahatlerim: a hotel plus a flight in the cart shows the trip plan card, which opens /plan/trip', async () => {
    mockCartItems = [hotelItem, flightItem];
    jest.spyOn(ordersApi, 'list').mockResolvedValue([]);
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText('Henüz siparişiniz yok.')).toBeTruthy());
    expect(screen.getByText('Seyahat planınız')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Seyahat planınız. Planı açar.'));
    expect(mockPush).toHaveBeenCalledWith('/plan/trip');
  });

  it('Seyahatlerim: a hotel alone shows no trip plan card', async () => {
    mockCartItems = [hotelItem];
    jest.spyOn(ordersApi, 'list').mockResolvedValue([]);
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText('Henüz siparişiniz yok.')).toBeTruthy());
    expect(screen.queryByText('Seyahat planınız')).toBeNull();
  });

  it('shows the empty state when the API returns no orders', async () => {
    jest.spyOn(ordersApi, 'list').mockResolvedValue([]);
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText('Henüz siparişiniz yok.')).toBeTruthy());
  });

  it('renders orders from the API, status from backend', async () => {
    jest.spyOn(ordersApi, 'list').mockResolvedValue([
      { id: 'abcdef1234', status: 'CONFIRMED', currency: 'TRY', totalAmount: 100, createdAt: '2026-01-01T00:00:00Z' },
    ]);
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText('Onaylandı')).toBeTruthy());
    expect(screen.getByText('#abcdef12')).toBeTruthy();
  });

  it('the card label starts with the visible trip title and the item count (screen reader)', async () => {
    jest.spyOn(ordersApi, 'list').mockResolvedValue([
      { id: 'd242fcb5aa', status: 'PENDING', currency: 'TRY', totalAmount: 2565.81, createdAt: '2026-01-01T00:00:00Z',
        items: [{ id: 'i1', vertical: 'FLIGHT', description: 'ZZ1421 IST-AYT, 26.01.2027 19:21', subtotal: 1, currency: 'TRY' }, { id: 'i2', vertical: 'HOTEL', description: 'Otel', subtotal: 1, currency: 'TRY' }] },
    ] as never);
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText('#d242fcb5')).toBeTruthy());
    const card = screen.getByRole('button', { name: /^Uçuş · ZZ1421/ });
    expect(card.props.accessibilityLabel).toMatch(/^Uçuş · ZZ1421 IST-AYT, 26\.01\.2027 19:21, 2 kalem, Sipariş d242fcb5, /);
  });

  it('shows an error with retry when offline', async () => {
    jest.spyOn(ordersApi, 'list').mockRejectedValue(new ApiError('x', 0, 'NETWORK'));
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText(/Çevrimdışısınız/)).toBeTruthy());
    expect(screen.getByLabelText('Tekrar dene')).toBeTruthy();
  });

  it('offline: shows the last cached list read-only with a cevrimdisi note', async () => {
    jest.spyOn(ordersApi, 'list').mockResolvedValueOnce([
      { id: 'cached1234', status: 'CONFIRMED', currency: 'TRY', totalAmount: 50, createdAt: '2026-01-01T00:00:00Z' },
    ]);
    const first = await render(<Orders />);
    await waitFor(() => expect(screen.getByText('#cached12')).toBeTruthy());
    first.unmount();
    jest.spyOn(ordersApi, 'list').mockRejectedValue(new ApiError('x', 0, 'NETWORK'));
    await render(<Orders />);
    await waitFor(() => expect(screen.getByText(/^Çevrimdışı: .*kayıtlı liste/)).toBeTruthy());
    expect(screen.getByText('#cached12')).toBeTruthy();
  });
});
