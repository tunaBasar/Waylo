import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

/** DECISIONS-3112 section 6 (LEGAL-DRAFTS-CONTRACT): draft legal texts, empty company data, twins identical. */
let sequence = 0;
const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
async function load(path) {
  const { outputText } = ts.transpileModule(await read(path), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}

const textsSrc = await read('../src/lib/legal-texts.ts');
const companySrc = await read('../src/lib/legal-company.ts');
const t = await load('../src/lib/legal-texts.ts');
const c = await load('../src/lib/legal-company.ts');

test('web and app twins are identical', async () => {
  assert.equal(await read('../../mobile/src/features/legal/legalTexts.ts'), textsSrc);
  assert.equal(await read('../../mobile/src/features/legal/legalCompany.ts'), companySrc);
});

test('company data is empty, no invented value', () => {
  for (const [k, v] of Object.entries(c.LEGAL_COMPANY)) assert.equal(v, '', `${k} must stay empty until the company gives it`);
  assert.equal(c.companyValue('unvan'), '[Şirket unvanı eklenecek]');
  assert.equal(c.companyValue('mersis'), '[MERSİS numarası eklenecek]');
  assert.equal(c.companyValue('mersis', { ...c.LEGAL_COMPANY, mersis: ' 123 ' }), '123');
  assert.equal(c.fillCompany('{unvan}, {bilinmeyen}'), '[Şirket unvanı eklenecek], {bilinmeyen}');
});

test('outside the drafts a missing company value is left out, never shown as a placeholder', () => {
  assert.equal(c.companyKnown('unvan'), false);
  assert.equal(c.fillCompanyKnown('Waylo, {unvan}'), 'Waylo');
  assert.equal(c.fillCompanyKnown('{acenteBelgeNo}'), null);
  assert.equal(c.fillCompanyKnown('Waylo, {unvan}', { ...c.LEGAL_COMPANY, unvan: 'Waylo A.Ş.' }), 'Waylo, Waylo A.Ş.');
  assert.equal(c.fillCompanyKnown('Ege Tur'), 'Ege Tur');
});

test('no placeholder numbers, phone numbers or e-mail addresses in the texts', () => {
  for (const [name, src] of [['legal-texts', textsSrc], ['legal-company', companySrc]]) {
    const code = src.replace(/^\s*(\/\*\*|\*|\/\/).*$/gm, ''); // comments may explain the rule
    assert.doesNotMatch(code, /0000/, `${name}: placeholder number`);
    assert.doesNotMatch(code, /\b\d{10,16}\b/, `${name}: MERSİS, tax or phone like number`);
    assert.doesNotMatch(code, /(\+90|\b0?5\d{2})[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/, `${name}: phone number`);
    assert.doesNotMatch(code, /[\w.+-]+@[\w-]+\.[\w.]+/, `${name}: e-mail address`);
    assert.doesNotMatch(code, /\b(DEMO|örnek|Ltd\. Şti\.|A\.Ş\.)/i, `${name}: sample company`);
  }
});

test('every number in the texts is a law, article, date or rule from the code', () => {
  const allowed = new Set(['6502', '6698', '6563', '1618', '29188', '14', '30', '7', '6', '11', '13', '10', '5', '48', '68', '73', '9', '15', '2', '1', '18', '24', '20', '12', '16', '51', '4', '19',
    // own flights: children 2-17 pay 25% less (flight-service child fare rule, same text as the flight search)
    '17', '25',
    // car rental: the company sees the profile phone up to 3 days after the return (FleetService.PHONE_AFTER_RETURN)
    '3'] );
  const nums = (JSON.stringify(t.LEGAL_PAGES) + t.noWithdrawalText('HOTEL') + t.noWithdrawalText('BUS') + t.noWithdrawalText('TOUR')).match(/\d+/g) ?? [];
  for (const n of nums) assert.ok(allowed.has(n), `unexpected number ${n}`);
});

test('nine pages, each with sections; company tokens are known keys', () => {
  const slugs = t.LEGAL_PAGES.map((p) => p.slug);
  assert.deepEqual(slugs, ['gizlilik', 'kullanim-kosullari', 'on-bilgilendirme', 'mesafeli-satis', 'iptal-iade', 'cerezler', 'hakkimizda', 'iletisim', 'paket-tur']);
  for (const p of t.LEGAL_PAGES) {
    assert.ok(p.sections.length > 0 && p.sections.every((s) => s.body.length > 0), p.slug);
    for (const s of p.sections) for (const b of s.body) {
      for (const [, k] of b.matchAll(/\{(\w+)\}/g)) assert.ok(k in c.COMPANY_LABELS, `${p.slug}: unknown token ${k}`);
      assert.doesNotMatch(c.fillCompany(b), /\{\w+\}/);
    }
  }
  assert.equal(t.LEGAL_DRAFT_NOTE, 'Taslak metin. Avukat onayından geçmedi.');
  assert.equal(t.legalPage('yok'), null);
  assert.equal(t.legalPath('gizlilik'), '/yasal/gizlilik');
});

test('privacy notice says "[Süre belirlenecek]" where the code has no retention rule', () => {
  const body = JSON.stringify(t.legalPage('gizlilik'));
  assert.match(body, /\[Süre belirlenecek\]/);
  assert.match(body, /7 gün sonra silinir/);
  assert.match(body, /Duffel Technology Ltd\./);
  assert.match(body, /m\.9/);
});

test('acceptance box wording and the bus notice (notice, not consent)', () => {
  assert.equal(t.LEGAL_ACCEPT_TEXT, 'Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum, onaylıyorum.');
  assert.match(t.BUS_PASSENGER_NOTICE_TEXT, /^Yolcu aydınlatma metnini okudum\./);
  assert.match(t.BUS_PASSENGER_NOTICE_TEXT, /yasal yükümlülüğü gereği U-ETDS/);
  assert.doesNotMatch(t.BUS_PASSENGER_NOTICE_TEXT, /kabul ediyorum|rıza/);
});

test('seller box: an unknown provider says "eklenecek", an unknown licence is left out (D142), flights name Duffel', () => {
  const hotel = t.sellerBoxLines({ vertical: 'HOTEL', provider: 'Deniz Otel', licence: null });
  assert.deepEqual(hotel.map((l) => l.value), ['Deniz Otel', 'Waylo, {unvan}', '{acenteBelgeNo}']);
  assert.equal(c.fillCompany(hotel[1].value), 'Waylo, [Şirket unvanı eklenecek]');
  const car = t.sellerBoxLines({ vertical: 'CAR', provider: ' ', licence: 'B2-1' });
  assert.equal(car[0].value, 'eklenecek');
  assert.equal(car[1].value, 'B2-1');
  assert.ok(t.sellerBoxLines({ vertical: 'FLIGHT', provider: 'Pegasus', supplier: 'DUFFEL' }).some((l) => l.value === 'Duffel Technology Ltd.'));
  assert.ok(!t.sellerBoxLines({ vertical: 'FLIGHT', provider: 'Waylo Air', supplier: 'INTERNAL' }).some((l) => /Duffel/.test(l.value)));
  assert.ok(!t.sellerBoxLines({ vertical: 'FLIGHT', provider: 'X' }).some((l) => /Duffel/.test(l.value)));
  const tour = t.sellerBoxLines({ vertical: 'TOUR', provider: 'Acente', licence: null });
  assert.equal(tour[1].label, 'TÜRSAB belge no');
  assert.equal(tour[1].value, 'eklenecek');
});

test('round 2 facts: cookies, car deposit and cancel, flights, points, mail link, guest line, tour', () => {
  const all = JSON.stringify(t.LEGAL_PAGES);
  assert.match(all, /waylo_lang/);
  assert.match(all, /waylo_currency/);
  assert.match(all, /1 yıl/);
  assert.doesNotMatch(all, /kendi çerezini yerleştirmez/);
  assert.doesNotMatch(all, /[Ss]onradan ek ücret alınmaz/);
  assert.match(all, /depozito/);
  assert.match(all, /teslim saatinden 24 saat öncesine kadar ücretsiz iptal/);
  assert.match(all, /ehliyet süresinde onaylanmazsa araç ücretsiz iptal/);
  assert.match(all, /online check-in yapıldıktan sonra iptal yapılamaz/);
  assert.match(all, /firma aracın dönüşünü onayladığında/);
  assert.match(all, /iade edilen tutar oranında/);
  assert.doesNotMatch(all, /QR kod sipariş sayfasında ve onay e-postasında/);
  assert.doesNotMatch(t.GUEST_NOTICE_TEXT, /yalnız/);
  for (const w of [/vasinin adı ve telefonu/, /ehliyeti veren ülke/, /üçüncü dosya/, /sürümü, zamanı ve kanalı/, /Araç dönüşü/, /Kurumsal faturada/, /30 gün sonra silinir/, /turda katılımcıların/]) assert.match(all, w);
  // D135: the general page names the compulsory insurance, the order's own contract the policy of the sale
  assert.match(all, /Zorunlu paket tur sigortası \(1618 sayılı Kanun m\.12\)/);
  assert.match(t.noWithdrawalText('TOUR'), /Paket Tur Sözleşmeleri Yönetmeliği/);
  assert.notEqual(t.LEGAL_DOC_VERSION, 'taslak-2026-12-31');
  const s = JSON.stringify(t.orderContractSections({ orderId: 'o', createdText: 'x', totalText: 'y', items: [
    { vertical: 'CAR', title: 'Araç', provider: 'Firma', amountText: 'z', carTerms: ['Depozito (teslimde firma alır): 5.000,00 TRY'] },
    { vertical: 'TOUR', title: 'Tur', provider: 'Acente', amountText: 'z' },
  ] }));
  assert.match(s, /Depozito \(teslimde firma alır\): 5\.000,00 TRY/);
  assert.match(s, /Sigorta: acente poliçe bilgisini henüz girmedi\./); assert.doesNotMatch(s, /\[.*ekleyecek\]/);
  const s2 = JSON.stringify(t.orderContractSections({ orderId: 'o', createdText: 'x', totalText: 'y', items: [
    { vertical: 'TOUR', title: 'Tur', provider: 'Acente', amountText: 'z', tourInsurance: 'Zorunlu paket tur sigortası: ÖRNEK Sigorta A.Ş., poliçe no P-1, 01.01.2027-31.12.2027' },
  ] }));
  assert.match(s2, /poliçe no P-1/);
  assert.doesNotMatch(s2, /poliçe bilgisini henüz girmedi/);
  assert.match(s, /depozitodan düşebilir/);
});

test('order documents: items, prices, cancel terms, no withdrawal reason, complaint ways, own share', () => {
  const s = t.orderContractSections({
    orderId: 'o-1', createdText: '31.12.2026 10:00', totalText: '₺4.500,00', shareText: '₺1.500,00',
    items: [
      { vertical: 'HOTEL', title: 'Otel', provider: 'Deniz Otel', amountText: '₺3.100,00', taxText: 'KDV ₺276,79', cancelText: '18.01.2027 gün sonuna kadar ücretsiz iptal' },
      { vertical: 'BUS', title: 'Otobüs', provider: null, amountText: '₺1.400,00', cancelText: '' },
    ],
  });
  const all = JSON.stringify(s);
  assert.equal(s[0].title, 'Ön bilgilendirme formu');
  assert.match(all, /Vergiler dahil: KDV ₺276,79/);
  assert.match(all, /18\.01\.2027 gün sonuna kadar ücretsiz iptal/);
  assert.match(all, /Ödemeden önce sipariş sayfasında gösterilir/);
  assert.match(all, /m\.15\/1-g/);
  assert.match(all, /m\.2\/2-h/);
  assert.match(all, /tüketici hakem heyetine/);
  assert.match(all, /Sizin payınız: ₺1\.500,00/);
  assert.equal(t.orderContractPath('a b'), '/orders/a%20b/sozlesme');
});

test('round 3: package tour m.16 rules in plain words, veli, no "hiç ücretsiz iptal yoktur", binding note key', () => {
  const tour = JSON.stringify(t.legalPage('paket-tur'));
  assert.match(tour, /en az 30 gün önce feshederseniz, ödenmesi zorunlu vergi, harç/);
  assert.match(tour, /yalnız sözleşmede, yani turun iptal koşulunda yazan kesinti/);
  assert.match(tour, /en geç 14 gün içinde/);
  assert.match(tour, /öngöremediğiniz ve engelleyemediğiniz bir durum veya mücbir sebep/);
  assert.match(tour, /üçüncü kişilere ödenmiş, belgelenebilen ve geri alınamayan bedeller/);
  assert.match(tour, /belgelerinizi ekleyin/);
  assert.doesNotMatch(tour, /kaçınılmaz ve olağanüstü/);
  assert.match(tour, /yüzde beşini geçmez/);
  assert.doesNotMatch(JSON.stringify(t.legalPage('iptal-iade')), /hiç ücretsiz iptal yoktur/);
  assert.match(JSON.stringify(t.LEGAL_PAGES), /velinin veya vasinin adı ve telefonu/);
  assert.equal(t.LEGAL_TURKISH_BINDING_NOTE, 'Bu metin Türkçedir. Bağlayıcı olan Türkçe metindir.');
});
