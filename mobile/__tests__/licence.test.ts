import {
  isLicenceCode, licenceErrorText, photoType, precheckText, profileRowText, statusLabel, statusTone, licenceFormProblem, validateLicenceForm, validatePhotos,
  type DriverLicence,
} from '@/features/licence/rules';

const TODAY = new Date(2026, 10, 29);
const ok = { fullName: 'Ayşe Yılmaz', licenceClass: 'B', birthDate: '1990-05-10', issueDate: '2015-06-01', expiryDate: '2035-06-01' };
const lic = (over: Partial<DriverLicence>): DriverLicence => ({
  status: 'PENDING', fullName: 'A B', licenceClass: 'B', birthDate: '1990-05-10', issueDate: '2015-06-01', expiryDate: '2035-06-01',
  rejectReason: null, reviewedAt: null, createdAt: '2026-11-29T00:00:00', ...over,
});

describe('licence form validation (mirrors backend)', () => {
  it('accepts a valid form', () => expect(validateLicenceForm(ok, TODAY)).toBeNull());
  it('rejects short name and bad class', () => {
    expect(validateLicenceForm({ ...ok, fullName: 'A' }, TODAY)).toMatch(/Ad soyad/);
    expect(validateLicenceForm({ ...ok, licenceClass: 'C' }, TODAY)).toMatch(/B veya BE/);
  });
  it('rejects missing or malformed dates', () => {
    expect(validateLicenceForm({ ...ok, birthDate: '' }, TODAY)).toMatch(/Tarih/);
    expect(validateLicenceForm({ ...ok, expiryDate: '2035-02-31' }, TODAY)).toMatch(/Tarih/);
  });
  it('requires age 18 today', () => {
    expect(validateLicenceForm({ ...ok, birthDate: '2008-11-30', issueDate: '2026-01-01' }, TODAY)).toMatch(/18 yaşında/);
    expect(validateLicenceForm({ ...ok, birthDate: '2008-11-29', issueDate: '2026-11-29' }, TODAY)).toBeNull();
  });
  it('issue date: not future, not before 18th birthday', () => {
    expect(validateLicenceForm({ ...ok, issueDate: '2026-11-30' }, TODAY)).toMatch(/gelecekte/);
    expect(validateLicenceForm({ ...ok, issueDate: '2008-05-09' }, TODAY)).toMatch(/18. doğum/);
  });
  it('expiry: after today and after issue', () => {
    expect(validateLicenceForm({ ...ok, expiryDate: '2026-11-29' }, TODAY)).toMatch(/bugünden sonra/);
    expect(validateLicenceForm({ ...ok, issueDate: '2026-11-29', expiryDate: '2026-11-29' }, TODAY)).toMatch(/bugünden sonra/);
  });
  it('needs both photos', () => {
    expect(validatePhotos(null, {})).toMatch(/ön yüz/);
    expect(validatePhotos({}, null)).toMatch(/arka yüz/);
    expect(validatePhotos({}, {})).toBeNull();
  });
});

describe('licence status and texts', () => {
  it('labels and tones', () => {
    expect(statusLabel('PENDING')).toBe('Onay bekliyor');
    expect(statusLabel('APPROVED')).toBe('Onaylandı');
    expect(statusLabel('REJECTED')).toBe('Reddedildi');
    expect(statusTone('APPROVED')).toBe('success');
    expect(statusTone('REJECTED')).toBe('error');
    expect(statusTone('PENDING')).toBe('warning');
  });
  it('profile row', () => {
    expect(profileRowText(null)).toBe('Yüklenmedi');
    expect(profileRowText(lic({ status: 'APPROVED' }))).toBe('Onaylandı');
  });
  it('pre-check note', () => {
    expect(precheckText(null, false)).toBeNull();
    expect(precheckText(null, true)).toBe('Araç kiralamak için onaylı ehliyet gerekir. Ehliyetinizi yükleyin.');
    expect(precheckText(lic({}), true)).toBe('Ehliyetiniz inceleniyor. Onaydan sonra araç kiralayabilirsiniz.');
    expect(precheckText(lic({ status: 'REJECTED', rejectReason: 'Fotoğraf okunmuyor' }), true)).toBe('Ehliyetiniz onaylanmadı: Fotoğraf okunmuyor. Yeniden yükleyin.');
    expect(precheckText(lic({ status: 'APPROVED' }), true)).toBeNull();
  });
});

describe('order error mapping', () => {
  it('maps each code to the contract text', () => {
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_REQUIRED' })).toMatch(/onaylı ehliyet gerekir/);
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_PENDING', message: 'Araç alışına 24 saatten az kaldı.' })).toMatch(/24 saatten az/);
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_PENDING', message: 'The driving licence is waiting for approval' })).toMatch(/onay bekliyor/);
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_EXPIRED' })).toBe('Ehliyetinizin geçerlilik tarihi dönüş tarihinden önce bitiyor.');
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_CLASS' })).toBe('Bu araç için B sınıfı ehliyet gerekir.');
  });
  it('rejected text carries the reason from the server message', () => {
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_REJECTED', message: 'Ehliyetiniz onaylanmadı: Bulanık. Yeniden yükleyin.' })).toBe('Ehliyetiniz onaylanmadı: Bulanık. Yeniden yükleyin.');
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_REJECTED', message: 'x' })).toBe('Ehliyetiniz onaylanmadı. Yeniden yükleyin.');
  });
  it('too new takes n from the message', () => {
    expect(licenceErrorText({ code: 'DRIVER_LICENCE_TOO_NEW', message: 'en az 3 yıllık ehliyet gerekir' })).toBe('Bu araç sınıfı için ehliyetiniz en az 3 yıllık olmalı.');
  });
  it('too young keeps the server text, other codes are not licence errors', () => {
    expect(licenceErrorText({ code: 'DRIVER_TOO_YOUNG', message: 'Sürücü en az 21 yaşında olmalı' })).toBe('Sürücü en az 21 yaşında olmalı');
    expect(licenceErrorText({ code: 'OTHER', message: 'x' })).toBeNull();
    expect(isLicenceCode('DRIVER_LICENCE_CLASS')).toBe(true);
    expect(isLicenceCode('X')).toBe(false);
  });
});

describe('photo type', () => {
  it('accepts jpeg and png only', () => {
    expect(photoType('image/jpeg', null)).toBe('image/jpeg');
    expect(photoType(null, 'a.PNG')).toBe('image/png');
    expect(photoType('image/heic', 'a.heic')).toBeNull();
  });
});

describe('licenceFormProblem', () => {
  it('gives a code and the fields to mark', () => {
    expect(licenceFormProblem(ok, TODAY)).toBeNull();
    expect(licenceFormProblem({ ...ok, fullName: 'A' }, TODAY)).toEqual({ code: 'NAME_SHORT', fields: ['fullName'] });
    expect(licenceFormProblem({ ...ok, birthDate: '2015-01-01' }, TODAY)).toEqual({ code: 'UNDER_18', fields: ['birthDate'] });
    expect(licenceFormProblem({ ...ok, expiryDate: '2020-01-01' }, TODAY)?.fields).toEqual(['expiryDate']);
  });
});
