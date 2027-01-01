import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = (await readFile(new URL('../src/lib/payout-profile.ts', import.meta.url), 'utf8'))
  .replace("import { api } from './api';", 'const api = {};')
  .replace("import type { BankAccountStatus, LegalType } from './partner';", '');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

const goodForm = {
  legalForm: 'LIMITED_OR_JOINT_STOCK_COMPANY', legalTitle: 'Örnek Turizm A.Ş.', contactFirstName: 'Ayşe', contactLastName: 'Yılmaz',
  identityNumber: '10000000146', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Atatürk Caddesi No 1', city: 'İstanbul',
  email: 'ayse@example.com', gsmNumber: '0532 111 22 33',
};

test('status badges use the contract texts', () => {
  assert.deepEqual(m.profileBadge({ status: 'DRAFT' }), { label: 'Onaya gönderilmedi', tone: 'neutral' });
  assert.deepEqual(m.profileBadge({ status: 'SUBMITTED' }), { label: 'İncelemede', tone: 'warning' });
  assert.deepEqual(m.profileBadge({ status: 'ACTIVE' }), { label: 'Etkin', tone: 'success' });
  assert.deepEqual(m.profileBadge({ status: 'REJECTED', rejectReason: 'Vergi levhası okunmuyor' }), { label: 'Reddedildi: Vergi levhası okunmuyor', tone: 'error' });
  assert.deepEqual(m.profileBadge({ status: 'SYNC_FAILED' }), { label: 'iyzico kaydı başarısız', tone: 'error' });
});

test('admin sees the provider message as "iyzico: ..."', () => {
  assert.equal(m.syncErrorText('IBAN eksik'), 'iyzico: IBAN eksik');
  assert.equal(m.syncErrorText('  '), null);
  assert.equal(m.syncErrorText(null), null);
});

test('TCKN and VKN checksums', () => {
  assert.equal(m.isTckn('10000000146'), true);
  assert.equal(m.isTckn('10000000147'), false);
  assert.equal(m.isTckn('00000000000'), false);
  assert.equal(m.isTckn('1234'), false);
  assert.equal(m.isVkn('1234567890'), true);
  assert.equal(m.isVkn('1234567891'), false);
  assert.equal(m.isVkn('123'), false);
});

test('gsm numbers become E.164 with +90 as default', () => {
  assert.equal(m.normalizeGsmE164('0532 111 22 33'), '+905321112233');
  assert.equal(m.normalizeGsmE164('5321112233'), '+905321112233');
  assert.equal(m.normalizeGsmE164('+4915112345678'), '+4915112345678');
  assert.equal(m.normalizeGsmE164('212 111 22 33'), null);
});

test('profile validation: required fields and kept secrets', () => {
  const bad = m.validateProfile({ ...goodForm, identityNumber: '123', taxNumber: '', address: 'abc', email: 'x', gsmNumber: '1' });
  assert.equal(bad.input, null);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['address', 'email', 'gsmNumber', 'identityNumber', 'taxNumber']);
  // a stored identity and tax number may stay blank
  const kept = m.validateProfile({ ...goodForm, identityNumber: '', taxNumber: '' }, { identity: true, tax: true });
  assert.deepEqual(kept.errors, {});
  assert.equal(kept.input.identityNumber, undefined);
  assert.equal(kept.input.taxNumber, undefined);
  assert.equal(kept.input.gsmNumber, '+905321112233');
  // PERSONAL has no tax office
  const personal = m.validateProfile({ ...goodForm, legalForm: 'PERSONAL', taxOffice: '', taxNumber: '' });
  assert.deepEqual(personal.errors, {});
  assert.equal(personal.input.taxOffice, undefined);
});

test('form is prefilled from the organisation', () => {
  const f = m.initialProfileForm(null, { organizationName: 'Güneş Otel Ltd.', organizationLegalType: 'COMPANY', contactName: 'Ayşe Nur Yılmaz', contactPhone: '0532 111 22 33' });
  assert.equal(f.legalForm, 'LIMITED_OR_JOINT_STOCK_COMPANY');
  assert.equal(f.legalTitle, 'Güneş Otel Ltd.');
  assert.equal(f.contactFirstName, 'Ayşe Nur');
  assert.equal(f.contactLastName, 'Yılmaz');
  assert.equal(f.gsmNumber, '+905321112233');
  const p = m.initialProfileForm(null, { organizationName: 'X', organizationLegalType: 'INDIVIDUAL', contactName: 'Ali Veli' });
  assert.equal(p.legalForm, 'PERSONAL');
  assert.equal(p.legalTitle, 'Ali Veli');
});

test('only the owner edits and submits', () => {
  assert.equal(m.canEditProfile(false, null), false);
  assert.equal(m.canEditProfile(true, null), true);
  assert.equal(m.canSubmitProfile(true, { status: 'DRAFT' }), true);
  assert.equal(m.canSubmitProfile(true, { status: 'SUBMITTED' }), false);
  assert.equal(m.canSubmitProfile(false, { status: 'REJECTED' }), false);
});

test('earnings show the iyzico and Waylo parts only when they are above 0', () => {
  assert.deepEqual(m.settlementLines({}), []);
  assert.deepEqual(m.settlementLines({ providerSettledAmount: 0, wayloPayableAmount: 0 }), []);
  assert.deepEqual(m.settlementLines({ providerSettledAmount: 80, wayloPayableAmount: 5 }), [
    { label: 'iyzico tarafından aktarılan', amount: 80 }, { label: 'Waylo tarafından ödenecek', amount: 5 },
  ]);
});

test('a refunded row has no settlement line, even with old amounts (PERSONA-FIXES 1.2)', () => {
  assert.deepEqual(m.settlementLines({ escrowState: 'REFUNDED', providerSettledAmount: 0, wayloPayableAmount: 1367.5 }), []);
  assert.deepEqual(m.settlementLines({ escrowState: 'RELEASED', wayloPayableAmount: 5 }), [{ label: 'Waylo tarafından ödenecek', amount: 5 }]);
  assert.equal(m.REFUNDED_ROW_NOTE, 'Müşteriye iade edildi, size borç ya da alacak oluşmadı.');
  assert.equal(m.REFUNDED_COMMISSION_TEXT, 'alınmadı');
});

test('commission rate texts (PERSONA-FIXES 1.3)', () => {
  assert.equal(m.percentText(0.08), '%8');
  assert.equal(m.percentText('0.1200'), '%12');
  assert.equal(m.percentText(0.125), '%12,5');
  assert.equal(m.percentText(null), null);
  assert.equal(m.commissionNote([{ vertical: 'HOTEL', rate: 0.1, organizationSpecific: false, validFrom: null }]),
    "Waylo komisyonu: satış tutarının %10'u. Oran değişirse yalnız yeni satışlara uygulanır.");
  assert.match(m.commissionNote([{ vertical: 'BUS', rate: '0.0800', organizationSpecific: true, validFrom: null }]), /%8'i\./);
  assert.match(m.commissionNote([{ vertical: 'HOTEL', rate: 0.12, organizationSpecific: false, validFrom: null }]), /%12'si\./);
  assert.match(m.commissionNote([{ vertical: 'HOTEL', rate: 0.5, organizationSpecific: false, validFrom: null }]), /%50'si\./);
  assert.equal(m.commissionNote([]), null);
  assert.equal(m.commissionNote(null), null);
});

test('one text about how the money arrives, profile note by legal form (PERSONA-FIXES 1.4)', () => {
  assert.equal(m.MONEY_ARRIVAL_NOTE, "Payınız iki yoldan gelir. iyzico, hizmet tamamlanınca payınızı doğrudan banka hesabınıza aktarır. iyzico'nun aktarmadığı tutar çekilebilir bakiyenizde birikir: talep ettiğinizde Waylo onaylar ve banka havalesiyle gönderir.");
  assert.equal(m.profileNote('LIMITED_OR_JOINT_STOCK_COMPANY'), 'Bilgiler vergi levhanızla aynı olmalıdır.');
  assert.equal(m.profileNote('PRIVATE_COMPANY'), 'Bilgiler vergi levhanızla aynı olmalıdır.');
  assert.equal(m.profileNote('PERSONAL'), 'Bilgiler kimliğinizle aynı olmalıdır.');
  assert.doesNotMatch(m.PROFILE_NOTE, /iyzico/);
});

test('queue total counts the three lists', () => {
  assert.equal(m.queueTotal(null), 0);
  assert.equal(m.queueTotal({ processingIntents: [{}], manualReviews: [{}, {}], refundNeedsAdmin: [] }), 3);
});

test('PAYOUT_EMAIL_REJECTED has a formal Turkish text, other codes keep the server message', () => {
  assert.equal(m.payoutProfileErrorMessage('PAYOUT_EMAIL_REJECTED', 'x'),
    'Bu e-posta adresi ödeme altyapısı tarafından kabul edilmiyor. Gerçek bir alan adı kullanın ve adreste + işareti olmasın.');
  assert.equal(m.payoutProfileErrorMessage('OTHER', 'server text'), 'server text');
});

test('commission note: only the own vertical, the agreed rate wins (feedback s4: %10 / %8 for everybody)', () => {
  const all = [
    { vertical: 'HOTEL', rate: 0.1, organizationSpecific: false, validFrom: null },
    { vertical: 'BUS', rate: 0.08, organizationSpecific: false, validFrom: null },
    { vertical: 'TOUR', rate: 0.1, organizationSpecific: false, validFrom: null },
    { vertical: 'TOUR', rate: 0.07, organizationSpecific: true, validFrom: null },
  ];
  assert.match(m.commissionNote(all, 'TOUR'), /tutarının %7'si\./);
  assert.match(m.commissionNote(all, 'BUS'), /tutarının %8'i\./);
  assert.equal(m.commissionNote(all, 'CAR'), null);
  assert.equal(m.BUSINESS_VERTICAL.TRAVEL_AGENCY, 'TOUR');
});

test('refunded box says what it is: refunded to customers, nothing taken from the partner (feedback s3)', async () => {
  assert.equal(m.REFUNDED_TOTAL_LABEL, 'Müşterilere iade edilen satışlar (sizin net payınız)');
  assert.match(m.REFUNDED_TOTAL_NOTE, /sizden kesinti yapılmadı/);
  const page = await readFile(new URL('../src/app/partner/earnings/page.tsx', import.meta.url), 'utf8');
  assert.ok(!page.includes('İade edilen (net payınız)'));
  assert.match(page, /label=\{REFUNDED_TOTAL_LABEL\}/);
});
