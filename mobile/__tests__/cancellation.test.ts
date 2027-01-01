import { offerPolicyText, orderPolicyText, platformPolicyText } from '@/features/format';

const NOW = new Date(2026, 10, 26, 10, 0, 0);

describe('cancellation labels', () => {
  it('offer: future, same-day, past, non refundable', () => {
    expect(offerPolicyText('FREE_CANCELLATION', 2, '2026-12-05', NOW)).toBe('Girişten 2 gün öncesine, 02.12.2026 gün sonuna kadar ücretsiz iptal');
    expect(offerPolicyText('FREE_CANCELLATION', 2, '2026-11-26', NOW)).toBe('İade edilmez (ücretsiz iptal süresi geçti)');
    expect(offerPolicyText('FREE_CANCELLATION', 2, '2026-11-27', NOW)).toBe('İade edilmez (ücretsiz iptal süresi geçti)');
    expect(offerPolicyText('NON_REFUNDABLE', null, '2026-12-05', NOW)).toBe('İade edilmez');
  });

  it('order', () => {
    const now = new Date('2026-11-26T07:00:00Z');
    expect(orderPolicyText('FREE_UNTIL', 48, '2026-11-29T21:00:00Z', now)).toBe('29.11.2026 gün sonuna kadar ücretsiz iptal');
    expect(orderPolicyText('FREE_UNTIL', 48, '2026-11-24T21:00:00Z', now)).toBe('İade edilmez (ücretsiz iptal süresi geçti)');
    expect(orderPolicyText('FREE_CANCELLATION', null, '2026-11-25T21:00:00Z', now)).toBe('İade edilmez (ücretsiz iptal süresi geçti)');
    expect(orderPolicyText('FREE_UNTIL', 24, '2026-11-27T10:30:00Z', now)).toBe('Başlangıçtan 24 saat öncesine, 27.11.2026 13:30 saatine kadar ücretsiz iptal');
    expect(orderPolicyText('FREE_CANCELLATION', null, null, now)).toBe('Hizmet başlangıcına kadar ücretsiz iptal');
  });
});

describe('platform rule before booking', () => {
  const f = { policy: 'FREE_UNTIL', freeHoursBefore: 24 };
  const now = new Date('2026-11-20T00:00:00Z');
  it('generic text without a date', () => {
    expect(platformPolicyText('FLIGHT', f)).toBe('Kalkıştan 24 saat öncesine kadar ücretsiz iptal');
    expect(platformPolicyText('CAR', f)).toBe('Araç alışından 24 saat öncesine kadar ücretsiz iptal');
    expect(platformPolicyText('BUS', { policy: 'FREE_UNTIL', freeHoursBefore: 12 })).toBe('Kalkıştan 12 saat öncesine kadar tam iade. Sonrasında kalkışa kadar iptalde 6 ay geçerli açık bilet verilir, kalkıştan sonra iptal yapılamaz.');
    expect(platformPolicyText('FLIGHT', null)).toBeNull();
  });
  it('dated text in Istanbul time, and past', () => {
    expect(platformPolicyText('FLIGHT', f, '2026-11-28T08:45:00Z', now)).toBe('Kalkıştan 24 saat öncesine, 27.11.2026 11:45 saatine kadar ücretsiz iptal');
    expect(platformPolicyText('FLIGHT', f, '2026-11-20T10:00:00Z', now)).toBe('İade edilmez (ücretsiz iptal süresi geçti)');
  });
});
