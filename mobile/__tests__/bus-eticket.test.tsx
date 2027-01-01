import { render, screen, waitFor } from '@testing-library/react-native';
import BusETicketScreen from '../src/app/bus-eticket/[id]';
import { busApi } from '../src/features/bus/api';
import { ApiError } from '../src/api/client';
import { money } from '../src/features/format';
import {
  boardingInstant, busETicketHref, eTicketPartyLines, eTicketTime, ETICKET_CANCELLED_BAND, isETicketCancelled, type BusETicket,
} from '../src/features/bus/eticket';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'bk-1', policy: 'FREE_UNTIL', hours: '12' }),
  Stack: { Screen: () => null },
}));
jest.mock('expo-secure-store', () => ({}));

const ticket = (status: 'CONFIRMED' | 'CANCELLED'): BusETicket => ({
  booking: {
    id: 'bk-1', currency: 'TRY', totalAmount: 1700, status,
    tickets: [
      { id: 'tk-a', seatNo: 12, passengerName: 'Ayşe Yılmaz', gender: 'FEMALE', price: 850, identityNumber: '123*****90' },
      { id: 'tk-b', seatNo: 13, passengerName: 'Can Yılmaz', gender: 'MALE', price: 850, identityNumber: '987*****21' },
    ],
  },
  pnr: 'WB7K2Q', boardingStop: 'İstanbul Esenler Otogarı', boardingAt: '2099-03-10T20:00:00',
  alightingStop: 'Ankara AŞTİ', arrivalAt: '2099-03-11T01:30:00',
  sale: {
    carrierName: 'Örnek Yolculuk', carrierAuthorizationType: 'D2', carrierAuthorizationNumber: '1234',
    agentTradeName: 'Waylo Bilet A.Ş.', agentMersisNumber: '0123456789', agentAuthorizationNumber: 'A-99', agentAddress: 'Maslak, İstanbul',
  },
  agentTaxOffice: 'Maslak', agentTaxNumber: '1234567890',
});

describe('bus e-ticket helpers', () => {
  it('cancelled only when the booking is CANCELLED', () => {
    expect(isETicketCancelled(ticket('CANCELLED'))).toBe(true);
    expect(isETicketCancelled(ticket('CONFIRMED'))).toBe(false);
    expect(ETICKET_CANCELLED_BAND).toBe('İPTAL EDİLDİ');
  });

  it('carrier, seller, address and tax lines like the web e-ticket', () => {
    expect(eTicketPartyLines(ticket('CONFIRMED'))).toEqual([
      'Taşıyıcı: Örnek Yolculuk. Bileti Waylo aracılığıyla satın alıyorsunuz.',
      'Taşıyıcının yetki belgesi: D2 1234',
      'Aracı acente: Waylo Bilet A.Ş., MERSİS 0123456789, acente yetki belgesi A-99',
      'Acente adresi: Maslak, İstanbul',
      'Acente vergi: Maslak 1234567890',
    ]);
    expect(eTicketPartyLines({ ...ticket('CONFIRMED'), sale: null, agentTaxNumber: null })).toEqual([]);
  });

  it('the carrier address (BUS-COMPLIANCE 10.2 d) follows the carrier line; empty or missing is left out', () => {
    const t = ticket('CONFIRMED');
    const withAddress = { ...t, sale: { ...t.sale!, carrierAddress: 'Esenler Otogarı No: 12, İstanbul' } };
    expect(eTicketPartyLines(withAddress).slice(0, 4)).toEqual([
      'Taşıyıcı: Örnek Yolculuk. Bileti Waylo aracılığıyla satın alıyorsunuz.',
      'Taşıyıcının yetki belgesi: D2 1234',
      'Taşıyıcı adresi: Esenler Otogarı No: 12, İstanbul',
      'Aracı acente: Waylo Bilet A.Ş., MERSİS 0123456789, acente yetki belgesi A-99',
    ]);
    expect(eTicketPartyLines({ ...t, sale: { ...t.sale!, carrierAddress: '' } }).join('|')).not.toMatch(/Taşıyıcı adresi/);
    expect(eTicketPartyLines({ ...t, sale: { ...t.sale!, carrierAddress: null } }).join('|')).not.toMatch(/Taşıyıcı adresi/);
    expect(eTicketPartyLines({ ...t, sale: { ...t.sale!, carrierName: null, carrierAddress: 'Adres' } })[0]).toBe('Taşıyıcı adresi: Adres');
  });

  it('time and route helpers', () => {
    expect(eTicketTime('2099-03-10T20:00:00')).toBe('10.03.2099 20:00');
    expect(eTicketTime(null)).toBe('');
    expect(boardingInstant('2099-03-10T20:00:00')).toBe('2099-03-10T20:00:00+03:00');
    expect(boardingInstant(null)).toBeNull();
    expect(busETicketHref('bk 1')).toBe('/bus-eticket/bk%201');
    expect(busETicketHref('bk-1', 'FREE_UNTIL', 12)).toBe('/bus-eticket/bk-1?policy=FREE_UNTIL&hours=12');
    expect(busETicketHref('bk-1', null, 12)).toBe('/bus-eticket/bk-1');
  });
});

describe('bus e-ticket screen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows PNR, stops, seats, ticket numbers, carrier lines and the cancellation rule; no red band', async () => {
    const spy = jest.spyOn(busApi, 'eTicket').mockResolvedValue(ticket('CONFIRMED'));
    await render(<BusETicketScreen />);
    await waitFor(() => expect(screen.getByText('WB7K2Q')).toBeTruthy());
    expect(spy).toHaveBeenCalledWith('bk-1');
    expect(screen.getByText('İstanbul Esenler Otogarı')).toBeTruthy();
    expect(screen.getByText('Ankara AŞTİ')).toBeTruthy();
    expect(screen.getByText('20:00')).toBeTruthy();
    expect(screen.getByText('Ayşe Yılmaz')).toBeTruthy();
    expect(screen.getByText('Bilet no: tk-a')).toBeTruthy();
    expect(screen.getByText(new RegExp(`Kadın · 123\\*\\*\\*\\*\\*90 · ${money(850, 'TRY')}`))).toBeTruthy();
    expect(screen.getByText(`Toplam: ${money(1700, 'TRY')}`)).toBeTruthy();
    expect(screen.getByText(/Taşıyıcı: Örnek Yolculuk/)).toBeTruthy();
    expect(screen.getByText(/İptal koşulları: .*saatine kadar tam iade/)).toBeTruthy();
    expect(screen.queryByTestId('bus-eticket-cancelled')).toBeNull();
    expect(screen.queryByText('İPTAL EDİLDİ')).toBeNull();
  });

  it('cancelled ticket carries the red İPTAL EDİLDİ band and no cancellation rule', async () => {
    jest.spyOn(busApi, 'eTicket').mockResolvedValue(ticket('CANCELLED'));
    await render(<BusETicketScreen />);
    await waitFor(() => expect(screen.getByTestId('bus-eticket-cancelled')).toBeTruthy());
    expect(screen.getByText('İPTAL EDİLDİ')).toBeTruthy();
    expect(screen.queryByText(/İptal koşulları/)).toBeNull();
  });

  it('shows the error with retry when the e-ticket cannot be loaded', async () => {
    jest.spyOn(busApi, 'eTicket').mockRejectedValue(new ApiError('x', 0, 'NETWORK'));
    await render(<BusETicketScreen />);
    await waitFor(() => expect(screen.getByLabelText('Tekrar dene')).toBeTruthy());
  });
});
