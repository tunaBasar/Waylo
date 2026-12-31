import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const i18n = await load('../src/lib/i18n.ts');
const fx = await load('../src/lib/fx.ts');
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));

test('translate: Turkish source, English entry, fallback, placeholders, plural', () => {
  const dict = { 'Sepet': 'Cart', '{count} gece': { one: '{count} night', other: '{count} nights' }, 'Boş': ' ' };
  assert.equal(i18n.translate(dict, 'tr', 'Sepet'), 'Sepet');
  assert.equal(i18n.translate(dict, 'en', 'Sepet'), 'Cart');
  assert.equal(i18n.translate(dict, 'en', 'Bilinmeyen metin'), 'Bilinmeyen metin');
  assert.equal(i18n.translate(dict, 'en', 'Boş'), 'Boş');
  assert.equal(i18n.translate(null, 'en', 'Sepet'), 'Sepet');
  assert.equal(i18n.translate(dict, 'en', '{count} gece', { count: 1 }), '1 night');
  assert.equal(i18n.translate(dict, 'en', '{count} gece', { count: 3 }), '3 nights');
  assert.equal(i18n.translate(dict, 'tr', '{count} gece', { count: 3 }), '3 gece');
  assert.equal(i18n.translate(dict, 'en', 'toString'), 'toString');
  assert.equal(i18n.interpolate('{a} ve {b}', { a: 1 }), '1 ve {b}');
});

test('one order: stored choice, account, browser, Turkish; sign-in takes the account only without a stored choice (9.1, 9.3)', () => {
  assert.equal(i18n.chooseLanguage({ stored: 'tr', account: 'en', preferred: 'en-GB' }), 'tr');
  assert.equal(i18n.chooseLanguage({ stored: null, account: 'en', preferred: 'tr-TR' }), 'en');
  assert.equal(i18n.chooseLanguage({ stored: null, account: null, preferred: 'en-GB,tr;q=0.5' }), 'en');
  assert.equal(i18n.chooseLanguage({ stored: null, account: null, preferred: 'en-GB', detect: false }), 'tr');
  assert.equal(i18n.chooseLanguage({}), 'tr');
  assert.deepEqual(i18n.accountLanguageSync('en', null), { apply: 'en', send: null });
  assert.deepEqual(i18n.accountLanguageSync('en', 'tr'), { apply: null, send: 'tr' });
  assert.deepEqual(i18n.accountLanguageSync('tr', 'tr'), { apply: null, send: null });
  assert.deepEqual(i18n.accountLanguageSync(null, 'en'), { apply: null, send: 'en' });
  assert.deepEqual(i18n.accountLanguageSync(null, null), { apply: null, send: null });
});

test('language choice: cookie first, then the browser list (when detection is on), Turkish otherwise', () => {
  assert.equal(i18n.DETECT_FIRST_VISIT, true, 'phase 2: the first visit follows the browser (9.1)');
  assert.equal(i18n.resolveLang(null, 'en-GB,en;q=0.9,tr;q=0.8'), 'en');
  assert.equal(i18n.resolveLang(null, 'tr-TR,en;q=0.5'), 'tr');
  assert.equal(i18n.resolveLang('tr', 'en-GB'), 'tr');
  assert.equal(i18n.resolveLang(null, 'en-GB,en;q=0.9', false), 'tr');
  assert.equal(i18n.resolveLang('en', 'tr-TR'), 'en');
  assert.equal(i18n.isTurkishOnlyPath('/partner/orders'), true);
  assert.equal(i18n.isTurkishOnlyPath('/admin'), true);
  assert.equal(i18n.isTurkishOnlyPath('/isletme/basvuru'), true);
  assert.equal(i18n.isTurkishOnlyPath('/partnerler'), false);
  assert.equal(i18n.isTurkishOnlyPath('/hotels'), false);
  assert.equal(i18n.translate({ '{n} gece': { one: '{n} night', other: '{n} nights' } }, 'en', '{n} gece', { n: 1 }), '1 night');
  assert.equal(i18n.trT('{a} x', { a: 2 }), '2 x');
  assert.equal(i18n.resolveLang('en', 'tr-TR', true), 'en');
  assert.equal(i18n.resolveLang('xx', 'en-GB,en;q=0.9,tr;q=0.8', true), 'en');
  assert.equal(i18n.resolveLang(null, 'de-DE,tr;q=0.5,en;q=0.4', true), 'tr');
  assert.equal(i18n.resolveLang(null, 'tr;q=0.2,en;q=0.9', true), 'en');
  assert.equal(i18n.resolveLang(null, 'de-DE', true), 'tr');
  assert.equal(i18n.resolveLang(undefined, ['fr-FR', 'en-US'], true), 'en');
  assert.equal(i18n.resolveLang(undefined, null, true), 'tr');
  assert.equal(i18n.localeOf('en'), 'en-GB');
  assert.equal(i18n.localeOf('tr'), 'tr-TR');
});

test('dictionaryProblems catches differing placeholders, empty and malformed entries', () => {
  const bad = {
    '{count} yolcu': '{n} passengers',
    '{count} gece': { one: '{count} night', other: 'nights' },
    'Tamam': '',
    'Garip': 5,
    '{city} oteli': 'Hotel in {city}',
  };
  const p = i18n.dictionaryProblems(bad);
  assert.equal(p.length, 4, p.join('\n'));
  assert.ok(p.some(x => x.startsWith('placeholders differ: {count} yolcu')));
  assert.ok(p.some(x => x.startsWith('placeholders differ: {count} gece')));
  assert.ok(p.some(x => x.startsWith('empty: Tamam')));
  assert.ok(p.some(x => x.startsWith('malformed: Garip')));
});

test('dictionaryProblems catches glossary words, Turkish letters, missing plurals and web/app differences', () => {
  const p = i18n.dictionaryProblems({
    'Sepete git': 'Go to basket',
    'Alış': 'Pickup',
    'Bagaj': 'Luggage',
    'Ehliyet': "Driver's license",
    'İptal edildi': 'Canceled',
    'E-posta': 'E-mail',
    'Giriş saati': 'Check in time',
    'Şehir': 'Şehir — x',
    '{count} gece': '{count} nights',
    'Ortak': 'Shared',
  }, { 'Ortak': 'Common' });
  for (const want of ['use cart', 'use pick-up', 'use baggage', 'use licence', 'use driving licence', 'use cancelled', 'use email', 'use check-in',
    'Turkish letter: Şehir', 'em dash: Şehir', 'needs one/other: {count} gece', 'differs from the other app: Ortak']) {
    assert.ok(p.some(x => x.includes(want)), `${want}\n${p.join('\n')}`);
  }
  assert.deepEqual(i18n.dictionaryProblems({
    '{count} km': '{count} km', '{years} yıl ehliyetli': '{years} years licensed', '{pickup} alış': 'Pick-up {pickup}',
    'Waylo İşletme': 'Waylo İşletme', 'Sürüş belgesi': 'Driving licence', '{count} kalan': 'Left: {count}',
  }), []);
});

test('locales/en.json: every key keeps its placeholders, nothing empty, glossary words only', async () => {
  const app = JSON.parse(await readFile(new URL('../../mobile/src/locales/en.json', import.meta.url), 'utf8'));
  assert.ok(Object.keys(en).length > 0);
  assert.deepEqual(i18n.dictionaryProblems(en, app), []);
});

test('a key in both files has the same English (shared texts are translated once, in the web file)', async () => {
  const app = JSON.parse(await readFile(new URL('../../mobile/src/locales/en.json', import.meta.url), 'utf8'));
  const differ = Object.keys(app).filter(k => k in en && JSON.stringify(app[k]) !== JSON.stringify(en[k]));
  assert.deepEqual(differ, [], 'run node scripts/i18n-check.mjs --sync-app');
});

test('the texts of the chrome are translated', () => {
  for (const key of ['Sepet', 'Hesap', 'Giriş yap', 'Çıkış yap', 'Ayarlar', 'Dil', 'Yardım', 'Ana Sayfa', 'Seyahatlerim',
    'yaklaşık {amount}', 'Gösterilen para birimi', 'Ödeme Türk lirası (TRY) ile alınır. Diğer para birimlerindeki tutarlar yaklaşıktır.']) {
    assert.ok(typeof en[key] === 'string' && en[key].trim(), key);
  }
});

test('fx: lira to foreign only with a usable rate within 4 days', () => {
  const rates = [{ currency: 'EUR', tryPerUnit: '50.000000', date: '2026-12-29' }, { currency: 'USD', tryPerUnit: 40, date: '2026-12-26' },
    { currency: 'GBP', tryPerUnit: 0, date: '2026-12-31' }];
  assert.equal(fx.foreignAmount(3250, 'EUR', rates, '2026-12-31', 'en-GB'), '€ 65');
  assert.equal(fx.foreignAmount(3250, 'EUR', rates, '2027-01-02', 'en-GB'), '€ 65'); // 4 days: still shown
  assert.equal(fx.foreignAmount(3250, 'EUR', rates, '2027-01-03', 'en-GB'), null); // 5 days: too old
  assert.equal(fx.foreignAmount(3250, 'EUR', rates, '2026-12-28', 'en-GB'), null); // a rate from the future
  assert.equal(fx.foreignAmount(3250, 'USD', rates, '2026-12-31', 'en-GB'), null);
  assert.equal(fx.foreignAmount(3250, 'GBP', rates, '2026-12-31', 'en-GB'), null);
  assert.equal(fx.foreignAmount(3250, 'TRY', rates, '2026-12-31', 'en-GB'), null);
  assert.equal(fx.foreignAmount(3250, 'EUR', null, '2026-12-31', 'en-GB'), null);
  assert.equal(fx.foreignAmount(0, 'EUR', rates, '2026-12-31', 'en-GB'), null);
  assert.equal(fx.foreignAmount(20, 'EUR', rates, '2026-12-31', 'tr-TR'), '€ 0,4');
  assert.equal(fx.foreignAmount(125000, 'EUR', rates, '2026-12-31', 'tr-TR'), '€ 2.500');
  assert.equal(fx.parseCurrency('eur'), 'EUR');
  assert.equal(fx.parseCurrency('JPY'), 'TRY');
  assert.equal(fx.istanbulToday(new Date('2026-12-31T21:30:00Z')), '2027-01-01');
});

test('page title: the suffix stays, the head and the default title are translated, a missing key stays Turkish', async () => {
  const { translateTitle } = await load('../src/lib/page-title.ts');
  const t = (s) => i18n.translate(en, 'en', s);
  assert.equal(translateTitle('Sepet | Waylo', t), 'Cart | Waylo');
  assert.equal(translateTitle('Waylo: otel, uçak, otobüs ve araç tek sepette', t), en['Waylo: otel, uçak, otobüs ve araç tek sepette'] ?? 'Waylo: otel, uçak, otobüs ve araç tek sepette');
  assert.equal(translateTitle('Bilinmeyen sayfa | Waylo', t), 'Bilinmeyen sayfa | Waylo');
  assert.equal(translateTitle('Sepet | Waylo', s => s), 'Sepet | Waylo');
});

test('every customer page title of the metadata has an English entry', async () => {
  const { readdir } = await import('node:fs/promises');
  const missing = [];
  async function walk(dir) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
      if (e.isDirectory()) { if (!/^(admin|partner|isletme)$/.test(e.name)) await walk(p); continue; }
      if (!/^(layout|page)\.tsx$/.test(e.name)) continue;
      const src = await readFile(p, 'utf8');
      for (const m of src.matchAll(/(?:metadata|Metadata)[^;]*?title: '((?:[^'\\]|\\.)*)'/g)) {
        const title = m[1].replace(/\\'/g, "'");
        if (!(title in en)) missing.push(title);
      }
    }
  }
  await walk(new URL('../src/app/', import.meta.url));
  assert.deepEqual(missing, []);
});
