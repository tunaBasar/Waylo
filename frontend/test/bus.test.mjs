import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { connStub } from './_conn.mjs';

let sequence = 0;
const panelErrors = (await readFile(new URL('../src/lib/panel-errors.ts', import.meta.url), 'utf8')).replace(/^export /gm, '');
async function mod() {
  const source = await readFile(new URL('../src/lib/bus.ts', import.meta.url), 'utf8');
  const stub = "class ApiError extends Error { constructor(m, s, c) { super(m); this.status = s; this.code = c; } }\nconst api = {};\nconst SALES_CLOSED_MESSAGE = 'Bu ürün su anda satışa kapalı. Lütfen daha sonra tekrar deneyin veya destek ile iletişime geçin.';\n";
  const stripped = (await connStub()) + '\n' + stub + source.replace(/import \{[^}]+\} from '\.\/api';\n?/, '').replace(/import \{ friendlyFieldError \} from '\.\/panel-errors';\n?/, panelErrors);
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}

const m = await mod();
const seats = n => Array.from({ length: n }, (_, i) => ({ seatNo: i + 1, available: true, occupantGender: null }));

test('seatRows splits 2+2 into blocks of two', () => {
  const rows = m.seatRows('TWO_PLUS_TWO', seats(8));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].map(b => b.map(s => s.seatNo)), [[1, 2], [3, 4]]);
});

test('seatRows 2+1 has a single seat on the right', () => {
  const rows = m.seatRows('TWO_PLUS_ONE', seats(6));
  assert.deepEqual(rows[1].map(b => b.map(s => s.seatNo)), [[4, 5], [6]]);
});

test('neighborSeat matches the backend layout', () => {
  assert.equal(m.neighborSeat('TWO_PLUS_TWO', 1), 2);
  assert.equal(m.neighborSeat('TWO_PLUS_TWO', 2), 1);
  assert.equal(m.neighborSeat('TWO_PLUS_TWO', 3), 4);
  assert.equal(m.neighborSeat('TWO_PLUS_TWO', 5), 6);
  assert.equal(m.neighborSeat('TWO_PLUS_ONE', 3), null);
  assert.equal(m.neighborSeat('TWO_PLUS_ONE', 4), 5);
});

test('seatBlockedByGender: other gender neighbour blocks, same gender or own booking does not', () => {
  const s = seats(8);
  s[0] = { seatNo: 1, available: false, occupantGender: 'FEMALE' };
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', s, 2, 'MALE', [2]), true);
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', s, 2, 'FEMALE', [2]), false);
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', s, 3, 'MALE', [3]), false);
  const own = seats(8);
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', own, 2, 'MALE', [1, 2]), false);
});

test('validateFares requires full route and valid ranges', () => {
  assert.equal(m.validateFares(3, [{ fromSeq: 0, toSeq: 2, price: 500 }]), null);
  assert.match(m.validateFares(3, [{ fromSeq: 0, toSeq: 1, price: 300 }]), /güzergah/);
  assert.match(m.validateFares(3, [{ fromSeq: 0, toSeq: 3, price: 1 }]), /Geçersiz/);
  assert.match(m.validateFares(3, [{ fromSeq: 0, toSeq: 2, price: 5 }, { fromSeq: 0, toSeq: 2, price: 6 }]), /Tekrar/);
  assert.match(m.validateFares(3, [{ fromSeq: 0, toSeq: 2, price: 0 }]), /Fiyat/);
});

test('formatters', () => {
  assert.equal(m.formatTripTime('2027-02-02T22:05:00'), '02.02.2027 22:05');
  assert.equal(m.formatClock('2027-02-02T22:05:00'), '22:05');
  assert.equal(m.formatClock(null), '');
  assert.equal(m.formatMoney(500, 'TRY'), '500,00 TL');
  assert.equal(m.formatMoney(850, 'TRY'), '850,00 TL');
  assert.equal(m.formatMoney(1234.5, 'TRY'), '1.234,50 TL');
  assert.equal(m.formatMoney(1234567.891, 'TRY'), '1.234.567,89 TL');
  assert.equal(m.formatMoney(12, 'EUR'), '12,00 EUR');
});

test('busErrorMessage maps known codes and falls back', () => {
  assert.match(m.busErrorMessage('x', 'fb'), /fb/);
  assert.equal(m.busErrorMessage({}, 'fb'), 'fb');
});

test('missingBusDocumentsText uses Turkish labels, never the raw enum (F70)', () => {
  const t = m.missingBusDocumentsText(['TRANSPORT_AUTHORIZATION', 'TAX_CERTIFICATE', 'AGENCY_CONTRACT']);
  assert.equal(t, 'Eksik firma belgeleri: Yetki belgesi (D1/B1), Vergi levhası, Acentelik sözleşmesi. Belgeler sayfasından yükleyin.');
  assert.ok(!t.includes('TRANSPORT_AUTHORIZATION'));
  assert.match(m.missingBusDocumentsText(['SOMETHING_NEW']), /Bilinmiyor/);
  assert.ok(!m.missingBusDocumentsText(['SOMETHING_NEW']).includes('SOMETHING_NEW'));
});

test('busErrorMessage turns the trip rule texts into Turkish (F71)', () => {
  const E = class extends Error { constructor(msg, code) { super(msg); this.code = code; } };
  assert.match(m.busErrorMessage(new Error('Stop times must increase along the route'), 'fb'), /Durak saatleri güzergah boyunca ileri gitmeli/);
  assert.match(m.busErrorMessage(new Error('Departure is before arrival at stop 2'), 'fb'), /kalkış saati varış saatinden önce olamaz/);
  assert.match(m.busErrorMessage(new Error('A fare for the full route is required'), 'fb'), /Tüm güzergah/);
  assert.equal(m.busErrorMessage(new Error('Something unknown'), 'fb'), 'Something unknown');
  assert.equal(m.busErrorMessage(new Error(''), 'fb'), 'fb');
  void E;
});

test('tripBadge: a published trip of a company or bus that cannot sell is not shown as on sale (D-BUS-TRIP)', () => {
  assert.deepEqual(m.tripBadge('CANCELLED', true, true), { label: 'İptal', tone: 'neutral', hint: null });
  assert.equal(m.tripBadge('PUBLISHED', true, true).label, 'Satışta');
  const company = m.tripBadge('PUBLISHED', false, true);
  assert.equal(company.label, 'Satışta değil');
  assert.match(company.hint, /Firma onayı/);
  const bus = m.tripBadge('PUBLISHED', true, false);
  assert.equal(bus.label, 'Satışta değil');
  assert.match(bus.hint, /Otobüsün belgeleri/);
  // unknown (status call failed) does not claim anything negative
  assert.equal(m.tripBadge('PUBLISHED', null, null).label, 'Satışta');
});

test('authorization types: only D1 and B1 are scheduled, D2/B2 get the section 2.1 text', () => {
  assert.equal(m.isScheduledAuthorization('D1'), true);
  assert.equal(m.isScheduledAuthorization('B1'), true);
  assert.equal(m.isScheduledAuthorization('D2'), false);
  assert.equal(m.isScheduledAuthorization('B2'), false);
  assert.deepEqual(m.AUTHORIZATION_TYPES.map(a => a.value), ['D1', 'B1', 'D2', 'B2']);
  assert.ok(m.ORG_BUS_DOC_TYPES.includes('AGENCY_CONTRACT'));
  assert.match(m.BUS_DOC_HINT.AGENCY_CONTRACT, /adınıza bilet satabilmesi için acentelik sözleşmesi/);
  assert.equal(m.UNSCHEDULED_AUTHORIZATION_MESSAGE, 'Tarifesiz taşımacılık belgesiyle bilet satılamaz.');
});

test('validateAgentProfile: all fields required, tax 10-11 digits, MERSİS 16 digits, e-mail', () => {
  const ok = {
    tradeName: 'Waylo Seyahat Acentası (DEMO)', address: 'Demo Mah. 1, Ankara', authorizationNumber: 'F1-DEMO-0001',
    taxOffice: 'Demo VD', taxNumber: '1234567890', mersisNumber: '0123456789012345', phone: '+90 312 000 00 00',
    email: 'acente@waylo.demo',
  };
  assert.deepEqual(m.validateAgentProfile(ok), {});
  assert.equal(m.validateAgentProfile({ ...ok, tradeName: ' ' }).tradeName, 'Ticaret unvanı zorunlu.');
  assert.equal(m.validateAgentProfile({ ...ok, taxNumber: '123' }).taxNumber, 'Vergi no 10 veya 11 haneli olmalı.');
  assert.equal(m.validateAgentProfile({ ...ok, mersisNumber: '12345' }).mersisNumber, 'MERSİS no 16 haneli olmalı.');
  assert.equal(m.validateAgentProfile({ ...ok, email: 'yok' }).email, 'Geçerli bir e-posta girin.');
});

test('section 4: company setting lifts the client gender check, texts name it as the company rule', () => {
  const s = seats(4);
  s[0] = { seatNo: 1, available: false, occupantGender: 'FEMALE' };
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', s, 2, 'MALE', [2]), true);
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', s, 2, 'MALE', [2], false), true);
  assert.equal(m.seatBlockedByGender('TWO_PLUS_TWO', s, 2, 'MALE', [2], true), false);
  assert.match(m.seatRuleText(false), /^Firma kuralı: /);
  assert.match(m.seatRuleText(undefined), /oturamaz/);
  assert.match(m.seatRuleText(true), /izin veriyor/);
  assert.match(m.SEAT_GENDER_CONFLICT_TEXT, /^Firma kuralı: /);
});

test('section 3: contact errors mirror the backend, KVKK texts and names', () => {
  assert.deepEqual(m.contactErrors('+90 532 000 00 00', 'a@b.co'), {});
  assert.deepEqual(m.contactErrors('(0532) 000-0000', ' a@b.co '), {});
  assert.equal(m.contactErrors('', 'a@b.co').phone, 'Geçerli bir telefon numarası girin.');
  assert.equal(m.contactErrors('12ab345', 'a@b.co').phone, 'Geçerli bir telefon numarası girin.');
  assert.equal(m.contactErrors('123456', 'a@b.co').phone, 'Geçerli bir telefon numarası girin.');
  assert.equal(m.contactErrors('05320000000', 'yok').email, 'Geçerli bir e-posta adresi girin.');
  assert.equal(m.KVKK_CONSENT_TEXT, undefined); // the box text moved to lib/legal-texts BUS_PASSENGER_NOTICE_TEXT
  assert.equal(m.BUS_PRIVACY_PATH, '/bus/yolcu-aydinlatma');
  assert.equal(m.passengerFullName(' Ayşe ', ' Yılmaz '), 'Ayşe Yılmaz');
  assert.equal(m.nameComplete('Ayşe', ''), false);
  assert.equal(m.nameComplete('A', 'B'), true);
});

test('section 6.1: pre-contract lines, cancellation summary and withdrawal note', () => {
  const full = {
    carrierName: 'Acme Turizm', carrierAuthorizationType: 'D1', carrierAuthorizationNumber: 'D1-123',
    agentTradeName: 'Waylo Seyahat Acentası (DEMO)', agentMersisNumber: '0000000000000000', agentAuthorizationNumber: 'F1-DEMO-0001',
    agentAddress: 'DEMO',
  };
  assert.deepEqual(m.saleInfoLines(full), [
    'Taşıyıcı: Acme Turizm. Bileti Waylo aracılığıyla satın alıyorsunuz.',
      'Taşıyıcının yetki belgesi: D1 D1-123',
    'Aracı acente: Waylo Seyahat Acentası (DEMO), MERSİS 0000000000000000, acente yetki belgesi F1-DEMO-0001',
  ]);
  assert.deepEqual(m.saleInfoLines({ ...full, carrierAuthorizationNumber: null, agentTradeName: null }), ['Taşıyıcı: Acme Turizm. Bileti Waylo aracılığıyla satın alıyorsunuz.']);
  assert.deepEqual(m.saleInfoLines(null), []);
  assert.equal(m.BUS_CANCEL_SUMMARY, undefined, 'cancellation text comes only from lib/cancellation');
  assert.equal(m.NO_WITHDRAWAL_NOTE, 'Yolcu taşımacılığında 14 günlük cayma hakkı yoktur.');
});

test('section 6.2: e-ticket party lines carry carrier, agent, address and tax data', () => {
  const t = {
    booking: { tickets: [] }, pnr: 'ABCD1234', boardingStop: null, boardingAt: null, alightingStop: null, arrivalAt: null,
    sale: {
      carrierName: 'Acme Turizm', carrierAuthorizationType: 'D1', carrierAuthorizationNumber: 'D1-1',
      agentTradeName: 'Waylo (DEMO)', agentMersisNumber: '0000000000000000', agentAuthorizationNumber: 'F1-DEMO-0001', agentAddress: 'DEMO adres',
    },
    agentTaxOffice: 'DEMO VD', agentTaxNumber: '0000000000',
  };
  assert.deepEqual(m.eTicketPartyLines(t), [
    'Taşıyıcı: Acme Turizm. Bileti Waylo aracılığıyla satın alıyorsunuz.',
      'Taşıyıcının yetki belgesi: D1 D1-1',
    'Aracı acente: Waylo (DEMO), MERSİS 0000000000000000, acente yetki belgesi F1-DEMO-0001',
    'Acente adresi: DEMO adres',
    'Acente vergi: DEMO VD 0000000000',
  ]);
  // 10.2 (d): the carrier's own address comes right after the carrier line; empty or missing leaves it out
  const withAddress = { ...t, sale: { ...t.sale, carrierAddress: 'Esenler Otogarı No: 12, İstanbul' } };
  assert.deepEqual(m.eTicketPartyLines(withAddress), [
    'Taşıyıcı: Acme Turizm. Bileti Waylo aracılığıyla satın alıyorsunuz.',
      'Taşıyıcının yetki belgesi: D1 D1-1',
    'Taşıyıcı adresi: Esenler Otogarı No: 12, İstanbul',
    'Aracı acente: Waylo (DEMO), MERSİS 0000000000000000, acente yetki belgesi F1-DEMO-0001',
    'Acente adresi: DEMO adres',
    'Acente vergi: DEMO VD 0000000000',
  ]);
  assert.equal(m.eTicketPartyLines({ ...t, sale: { ...t.sale, carrierAddress: '' } }).some(l => l.startsWith('Taşıyıcı adresi')), false);
  assert.equal(m.eTicketPartyLines({ ...t, sale: { ...t.sale, carrierAddress: null } }).some(l => l.startsWith('Taşıyıcı adresi')), false);
  // no carrier name known: the address still shows, first
  const noName = { ...t, sale: { ...t.sale, carrierName: null, carrierAddress: 'Adres' } };
  assert.equal(m.eTicketPartyLines(noName)[0], 'Taşıyıcı adresi: Adres');
});
test('busErrorMessage: a connection problem reads the sentence of api.ts first (PERSONA-FIXES 14.2)', () => {
  assert.equal(m.busErrorMessage({ status: 0, code: 'NETWORK', message: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.' }, 'Yedek.'), 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
  assert.equal(m.busErrorMessage({ status: 0, code: 'TIMEOUT', message: 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.' }, 'Yedek.'), 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.');
  assert.match(m.busErrorMessage({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.' }, 'Yedek.'), /Servis şu an yanıt vermiyor/);
  assert.equal(m.busErrorMessage({ status: 500, code: null, message: '' }, 'Yedek.'), 'Yedek.');
});

test('i3: seatPlaceText names the row and window or aisle', () => {
  assert.equal(m.seatPlaceText('TWO_PLUS_ONE', 1, 30), 'ön sıra, cam kenarı');
  assert.equal(m.seatPlaceText('TWO_PLUS_ONE', 2, 30), 'ön sıra, koridor');
  assert.equal(m.seatPlaceText('TWO_PLUS_ONE', 3, 30), 'ön sıra, cam kenarı');
  assert.equal(m.seatPlaceText('TWO_PLUS_TWO', 7, 40), '2. sıra, koridor');
  assert.equal(m.seatPlaceText('TWO_PLUS_TWO', 40, 40), 'arka sıra, cam kenarı');
});
