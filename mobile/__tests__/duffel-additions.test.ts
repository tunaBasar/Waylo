import { isTicketingPending, policyKey, TICKETING_PENDING_TEXT, ticketingFailedText } from '@/features/flights/duffel';
import { splitErrorMessage } from '@/features/split/rules';

describe('duffel additions', () => {
  it('policy key: DUFFEL flights use FLIGHT_DUFFEL, the rest keep their vertical', () => {
    expect(policyKey('FLIGHT', { offerId: 'DFL.abc' })).toBe('FLIGHT_DUFFEL');
    expect(policyKey('FLIGHT', { supplier: 'DUFFEL' })).toBe('FLIGHT_DUFFEL');
    expect(policyKey('FLIGHT', { offerId: 'INT-1' })).toBe('FLIGHT');
    expect(policyKey('CAR', { offerId: 'DFL.abc' })).toBe('CAR');
  });

  it('ticketing pending note', () => {
    expect(isTicketingPending({ ticketingStatus: 'PENDING' })).toBe(true);
    expect(isTicketingPending({ ticketingStatus: 'TICKETED' })).toBe(false);
    expect(isTicketingPending({ ticketingStatus: 'FAILED' })).toBe(false);
    expect(isTicketingPending({})).toBe(false);
    expect(TICKETING_PENDING_TEXT).toBe('Biletiniz kesiliyor. Birkaç dakika içinde e-postayla bildireceğiz.');
    expect(ticketingFailedText({ ticketingStatus: 'FAILED', ticketingMessage: 'Havayolu bileti düzenlemedi.' })).toBe('Havayolu bileti düzenlemedi. Ücretiniz iade edildi.');
    expect(ticketingFailedText({ ticketingStatus: 'FAILED' })).toBe('Ücretiniz iade edildi.');
    expect(ticketingFailedText({ ticketingStatus: 'PENDING', ticketingMessage: 'x' })).toBeNull();
  });

  it('SPLIT_NOT_AVAILABLE text', () => {
    expect(splitErrorMessage({ code: 'SPLIT_NOT_AVAILABLE' })).toBe('Bu siparişte bölüşerek ödeme şu an kullanılamıyor.');
  });
});
