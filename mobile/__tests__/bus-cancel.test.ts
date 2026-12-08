import { busPolicyText, cancelBlockedText, cancelPreviewText, itemOutcomeText, platformPolicyText } from '@/features/format';

/** BUS-COMPLIANCE-CONTRACT.md section 5 texts on mobile: same wording as the web (frontend/src/lib/cancellation.ts). */
describe('bus cancellation texts', () => {
  const rule = { policy: 'FREE_UNTIL', freeHoursBefore: 12 };
  const dep = '2027-03-10T17:00:00Z'; // 20:00 Istanbul, full refund until 08:00

  it('platformPolicyText delegates BUS to busPolicyText', () => {
    expect(platformPolicyText('BUS', rule, dep, new Date('2027-03-10T04:00:00Z'))).toBe(busPolicyText(rule, dep, new Date('2027-03-10T04:00:00Z')));
    expect(busPolicyText(rule, dep, new Date('2027-03-10T04:00:00Z'))).toMatch(/^10\.03\.2027 08:00 saatine kadar tam iade\./);
  });

  it('cancel dialog shows the open ticket amount instead of a refund', () => {
    expect(cancelPreviewText(0, 'TRY', [{ outcome: 'OPEN_TICKET', chargedAmount: 850 }])).toMatch(/^Tam iade süresi geçtiği için para iadesi yapılmaz\. .*6 ay geçerli/);
    expect(cancelPreviewText(100, 'TRY', [{ outcome: 'REFUND', chargedAmount: 100 }])).toMatch(/iade edilecek$/);
    expect(cancelBlockedText('DEPARTED')).toBe('Otobüs kalkış yaptı, bilet iptal edilemez.');
  });

  it('item outcome shows the open ticket code', () => {
    expect(itemOutcomeText('OPEN_TICKET', '0 TL', 'ACIK-ABC')).toBe('Açık bilet verildi: ACIK-ABC (6 ay geçerli)');
    expect(itemOutcomeText('NO_SHOW', '0 TL')).toBe('Gelinmedi, iade yapılmadı');
  });
});
