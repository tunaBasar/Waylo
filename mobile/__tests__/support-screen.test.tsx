import { render, screen, waitFor } from '@testing-library/react-native';
import SupportList from '../src/app/support/index';
import { supportApi } from '../src/features/support/api';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }), usePathname: () => '/support', useFocusEffect: (cb: () => void) => { require('react').useEffect(cb, [cb]); }, Stack: { Screen: () => null } }));
jest.mock('expo-secure-store', () => ({}));

describe('Support list screen', () => {
  afterEach(() => jest.restoreAllMocks());
  const caps = { liveChat: false, channels: [], hours: null, decisionPending: true };

  it('shows the empty state', async () => {
    jest.spyOn(supportApi, 'capabilities').mockResolvedValue(caps);
    jest.spyOn(supportApi, 'myList').mockResolvedValue([]);
    await render(<SupportList />);
    await waitFor(() => expect(screen.getByText(/Henüz destek talebiniz yok/)).toBeTruthy());
    await waitFor(() => expect(screen.getByText(/Telefonla destek henüz yok/)).toBeTruthy());
    expect(screen.getByText('Yeni talep')).toBeTruthy();
    expect(screen.queryByText(/henüz belirlenmedi/)).toBeNull();
  });

  it('prints the topic, never "Sipariş #null", for a case without an order', async () => {
    jest.spyOn(supportApi, 'capabilities').mockResolvedValue(caps);
    jest.spyOn(supportApi, 'myList').mockResolvedValue([
      { id: 'c2', customerId: 'u', orderId: null, topic: 'BEFORE_ORDER', orderItemId: null, supplierOrganizationId: null, subject: 'Bebek yatağı', status: 'OPEN', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', messages: null },
    ]);
    await render(<SupportList />);
    await waitFor(() => expect(screen.getByText('Bebek yatağı')).toBeTruthy());
    expect(screen.getByText(/Satın almadan önce bir soru/)).toBeTruthy();
    expect(screen.queryByText(/null/)).toBeNull();
  });

  it('renders a case from the API', async () => {
    jest.spyOn(supportApi, 'capabilities').mockResolvedValue(caps);
    jest.spyOn(supportApi, 'myList').mockResolvedValue([
      { id: 'c1', customerId: 'u', orderId: 'o', orderItemId: null, supplierOrganizationId: null, subject: 'Oda sorunu', status: 'ANSWERED', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', messages: null },
    ]);
    await render(<SupportList />);
    await waitFor(() => expect(screen.getByText('Oda sorunu')).toBeTruthy());
    expect(screen.getByText('Yanıtlandı')).toBeTruthy();
  });
});
