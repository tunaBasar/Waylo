import { deleteLicenceWarning, licenceOrderNote, rentalLicenceText } from '@/features/licence/wait';
import { validateLicenceForm } from '@/features/licence/rules';

// DECISIONS-3112 section 2 in the app (the web suite also checks that wait.ts is the same code as lib/licence-wait.ts).
const NOW = Date.UTC(2027, 1, 1, 9, 0); // 01.02.2027 12:00 Istanbul

describe('ordering on a pending licence', () => {
  it('allows more than 24 h before pickup and names the deadline', () => {
    expect(licenceOrderNote({ status: 'PENDING' }, '2027-02-10T10:00', NOW)).toEqual({
      blocked: false,
      text: 'Ehliyetiniz inceleniyor. Siparişi şimdi verebilirsiniz. 09.02.2027 10:00 tarihine kadar onaylanmazsa araç ücretsiz iptal edilir ve tutar iade edilir.',
    });
  });
  it('refuses within 24 h', () => {
    expect(licenceOrderNote({ status: 'PENDING' }, '2027-02-02T11:00', NOW)).toEqual({ text: 'Alışı 02.02.2027 11:00 olan araca 24 saatten az kaldı. Ehliyetiniz onaylanmadan bu araç ayrılamaz.', blocked: true });
    expect(licenceOrderNote({ status: 'PENDING' }, '2027-01-02T09:00', Date.UTC(2026, 11, 31, 23, 50))?.blocked).toBe(false);
  });
  it('warns before deleting while a rental waits, and shows the order line', () => {
    expect(deleteLicenceWarning({ status: 'PENDING', waitingRentals: 2, nearestDeadline: '2027-02-09T07:00:00Z' })).toMatch(/2 araç kiralamanız var/);
    expect(rentalLicenceText({ licencePending: true, licenceDeadlineAt: '2027-02-09T07:00:00Z' })).toMatch(/^Ehliyet onayı bekleniyor/);
  });
});

describe('foreign licence form', () => {
  const today = new Date(2027, 1, 1);
  const f = { fullName: 'Anna Müller', licenceClass: 'OTHER', birthDate: '2000-06-01', issueDate: '2017-07-01', expiryDate: '2030-01-01' };
  it('takes "Diğer" and an issue before the 18th birthday abroad', () => expect(validateLicenceForm({ ...f, country: 'DE' }, today)).toBeNull());
  it('keeps the Turkish rules for TR', () => expect(validateLicenceForm({ ...f, country: 'TR' }, today)).toMatch(/B veya BE/));
});
