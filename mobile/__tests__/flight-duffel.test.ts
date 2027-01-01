import {
  ageOn, baggageText, birthDateError, changeText, DUFFEL_ERROR_MESSAGES, duffelPassengerError, duffelPassengerPayload, fxNote, isDuffelOffer,
  minutesText, normalizePhone, refundQuoteText, refundText, stopsText, ticketNameText, totalDurationText, transliterateName,
  type DuffelSegment,
} from '../src/features/flights/duffel';
import { flightErrorText } from '../src/features/flights/passengers';
import { flightPlaceToSuggestion } from '../src/features/places/api';
import { stripIdentities, needsIdentity } from '../src/features/cart/identity';
import type { CartItem } from '../src/api';

jest.mock('expo-secure-store', () => ({}));

const seg = (from: string, to: string, dep: string, arr: string): DuffelSegment => ({ flightNumber: 'ZZ1', departureAirport: from, arrivalAirport: to, departureTime: dep, arrivalTime: arr });

describe('names', () => {
  it('are transliterated to Latin capitals', () => {
    expect(transliterateName('Çağlar')).toBe('CAGLAR');
    expect(transliterateName('Öztürk')).toBe('OZTURK');
    expect(transliterateName('ığdır şükrü İnan')).toBe('IGDIR SUKRU INAN');
    expect(ticketNameText('Çağlar', 'Öztürk')).toBe('Bilette görünecek ad: CAGLAR OZTURK');
    expect(ticketNameText('', '')).toBe('');
  });
});

describe('stops and durations', () => {
  const one = [seg('AYT', 'IST', '2026-12-20T08:00:00Z', '2026-12-20T09:30:00Z'), seg('IST', 'LHR', '2026-12-20T10:50:00Z', '2026-12-20T14:00:00Z')];
  it('stops text', () => {
    expect(stopsText(undefined)).toBe('Aktarmasız');
    expect(stopsText([one[0]])).toBe('Aktarmasız');
    expect(stopsText(one)).toBe('1 aktarma (IST, 1 sa 20 dk)');
    expect(stopsText([...one, seg('LHR', 'JFK', '2026-12-20T16:00:00Z', '2026-12-20T20:00:00Z')])).toBe('2 aktarma (IST, 1 sa 20 dk · LHR, 2 sa)');
  });
  it('minutes and total duration', () => {
    expect(minutesText(45)).toBe('45 dk');
    expect(minutesText(120)).toBe('2 sa');
    expect(minutesText(80)).toBe('1 sa 20 dk');
    expect(totalDurationText({ durationMinutes: 215, departureTime: 'x', arrivalTime: 'y' })).toBe('3 sa 35 dk');
  });
});

describe('conditions and notes', () => {
  it('baggage', () => {
    expect(baggageText(null)).toBeNull();
    expect(baggageText({ carryOn: 1, checked: 0 })).toBe('Kabin bagajı');
    expect(baggageText({ carryOn: 0, checked: 2 })).toBe('2 kayıtlı bagaj');
    expect(baggageText({ carryOn: 0, checked: 0 })).toBe('Bagaj dahil değil');
  });
  it('refund and change', () => {
    expect(refundText({ allowed: true, penaltyTry: 1250 })).toBe('İade edilebilir, havayolu kuralına göre ceza en çok 1.250,00 TL. Kesin iade tutarını iptal ekranı havayolundan alır.');
    expect(refundText({ allowed: false, penaltyTry: null })).toBe('İade edilemez');
    expect(refundText(null)).toBeNull();
    expect(changeText({ allowed: false, penaltyTry: null })).toBe('Değişiklik yapılamaz');
  });
  it('fx note', () => {
    expect(fxNote({ supplierCurrency: 'USD', supplierTotal: 102.4, fxRate: 51.0468, fxDate: '2026-12-08' }))
      .toBe('Fiyat 102,40 USD üzerinden TCMB döviz satış kuru (51,0468, 08.12.2026) ile hesaplandı.');
    expect(fxNote({ supplierCurrency: 'TRY', supplierTotal: 5, fxRate: 1, fxDate: '2026-12-08' })).toBeNull();
  });
});

describe('passenger rules', () => {
  it('age is 18 on the departure day', () => {
    expect(ageOn('2008-12-21', '2026-12-20')).toBe(17);
    expect(ageOn('2008-12-20', '2026-12-20')).toBe(18);
    expect(birthDateError('2008-12-21', '2026-12-20')).toBe('Bu uçuşta 18 yaşından küçük yolcuları çocuk olarak ekleyin.');
    expect(birthDateError('1990-05-01', '2026-12-20')).toBeNull();
  });
  it('phone is E.164', () => {
    expect(normalizePhone('+90 532 111 22 33')).toBe('+905321112233');
    expect(normalizePhone('0532 111 22 33')).toBe('+905321112233');
    expect(normalizePhone('+90 ')).toBeNull();
  });
  it('passport only when required', () => {
    const ok = { gender: 'FEMALE' as const, birthDate: '1990-05-01', email: 'a@b.co', phone: '+90 532 111 22 33', passportNumber: '', passportCountry: '', passportExpiry: '' };
    const base = ['BIRTH_DATE', 'GENDER', 'EMAIL', 'PHONE'];
    expect(duffelPassengerError(ok, '2026-12-20', base)).toBeNull();
    expect(duffelPassengerError({ ...ok, gender: '' }, '2026-12-20', base)).toMatch(/Unvan/);
    expect(duffelPassengerError(ok, '2026-12-20', [...base, 'PASSPORT'])).toMatch(/Pasaport numarası/);
    expect(duffelPassengerPayload({ ...ok, passportNumber: 'U1', passportCountry: 'tr', passportExpiry: '2030-01-01' }, ['PASSPORT']).passportCountry).toBe('TR');
    expect(duffelPassengerPayload({ ...ok, passportNumber: 'U1' }, base)).not.toHaveProperty('passportNumber');
  });
});

describe('offers, quotes and errors', () => {
  it('offer kind', () => {
    expect(isDuffelOffer({ offerId: 'DFL.abc.sig', supplier: 'DUFFEL' })).toBe(true);
    expect(isDuffelOffer({ offerId: 'INT.1', supplier: 'INTERNAL' })).toBe(false);
  });
  it('refund quote text', () => {
    expect(refundQuoteText({ refundTry: 1000, refundTo: 'balance' })).toBe('İade tutarı: 1.000,00 TL. Hizmet bedeli iade edilmez.');
    expect(refundQuoteText({ refundTry: 0, refundTo: 'airline_credits' })).toBe('İade, havayolu kredisi olarak verilir; kod e-postayla gönderilir.');
  });
  it('error codes map to Turkish', () => {
    expect(DUFFEL_ERROR_MESSAGES.REFUND_QUOTE_EXPIRED).toBe('İade teklifinin süresi doldu. Tutar yeniden hesaplandı, lütfen tekrar onaylayın.');
    expect(flightErrorText('CANCEL_NOT_AVAILABLE')).toBe('Bu bilet çevrim içi iptal edilemiyor. Destek talebi açabilirsiniz.');
    expect(flightErrorText('SCHEDULE_CHANGED')).toContain('saatleri değişti');
    // offer problems are Turkish too, never the server's English message
    expect(flightErrorText('OFFER_EXPIRED')).toBe('Teklifin süresi doldu, lütfen yeniden arama yapın.');
    expect(flightErrorText('INVALID_OFFER')).toContain('yeniden arama');
    expect(flightErrorText('FARE_CHANGED')).toContain('Ücret değişti');
  });
});

describe('places and cart', () => {
  it('flight place suggestion', () => {
    expect(flightPlaceToSuggestion({ iataCode: 'LHR', name: 'Heathrow', cityName: 'Londra', countryCode: 'GB', type: 'airport' }))
      .toEqual({ key: 'airport-LHR', title: 'Heathrow (LHR)', subtitle: 'Londra', value: 'LHR' });
    expect(flightPlaceToSuggestion({ iataCode: 'LON', name: 'Londra', type: 'city' }).title).toBe('Londra (tüm havalimanları, LON)');
  });
  it('passport number is never stored and Duffel items need no TCKN', () => {
    const item = { id: 'a', vertical: 'FLIGHT', label: 'x', amount: 1, currency: 'TRY', request: { offerId: 'DFL.x.y', flightPassengers: [{ firstName: 'A', lastName: 'B' }], passportNumber: 'U123', passportCountry: 'TR' } } as unknown as CartItem;
    const stored = stripIdentities([item])[0];
    expect(stored.request).not.toHaveProperty('passportNumber');
    expect(stored.request.passportCountry).toBe('TR');
    expect(needsIdentity(item)).toBe(false);
  });
});
