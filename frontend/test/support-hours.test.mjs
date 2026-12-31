import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(file) {
  const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

// Istanbul is UTC+3. 2026-12-07 is a Monday, 2026-12-11 a Friday, 2026-12-12 a Saturday. Public holidays are not modelled.
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+03:00`);

test('expected reply text: weekday morning, evening, Friday evening, weekend', async () => {
  const { expectedReplyText, OUT_OF_HOURS_NOTE } = await load('support-hours.ts');
  assert.equal(expectedReplyText(at('2026-12-08', '10:30'), '42'), "Talebiniz alındı (#42). Beklenen yanıt: bugün 18.00'e kadar.");
  assert.equal(expectedReplyText(at('2026-12-08', '19:00'), '42'), `Talebiniz alındı (#42). Beklenen yanıt: yarın. ${OUT_OF_HOURS_NOTE}`);
  assert.equal(expectedReplyText(at('2026-12-11', '19:00'), '42'), `Talebiniz alındı (#42). Beklenen yanıt: pazartesi. ${OUT_OF_HOURS_NOTE}`);
  assert.equal(expectedReplyText(at('2026-12-12', '11:00'), '42'), `Talebiniz alındı (#42). Beklenen yanıt: pazartesi. ${OUT_OF_HOURS_NOTE}`);
  assert.match(expectedReplyText(at('2026-12-08', '07:00'), '42'), /bugün 18\.00'e kadar\. Şu an mesai dışındayız/);
});

test('working minutes skip nights and weekends', async () => {
  const { workingMinutesBetween } = await load('support-hours.ts');
  assert.equal(workingMinutesBetween(at('2026-12-07', '09:00'), at('2026-12-07', '18:00')), 9 * 60);
  assert.equal(workingMinutesBetween(at('2026-12-11', '17:00'), at('2026-12-14', '10:00')), 60 + 60);
});

test('delayed badge: only OPEN cases waiting more than 24 working hours', async () => {
  const { isDelayed } = await load('support-hours.ts');
  const created = at('2026-12-07', '09:00').toISOString();
  // 24 working hours from Monday 09.00: Mon 9 h + Tue 9 h + Wed 6 h = Wednesday 15.00 exactly ("more than", so still false)
  assert.equal(isDelayed('OPEN', created, at('2026-12-09', '15:00')), false);
  assert.equal(isDelayed('OPEN', created, at('2026-12-09', '15:01')), true);
  assert.equal(isDelayed('ANSWERED', created, at('2026-12-20', '13:00')), false);
  assert.equal(isDelayed('CLOSED', created, at('2026-12-20', '13:00')), false);
  // a weekend never counts
  assert.equal(isDelayed('OPEN', at('2026-12-11', '17:00').toISOString(), at('2026-12-13', '23:00')), false);
});

test('FAQ search is Turkish case and i/ı aware', async () => {
  const { FAQ_GROUPS, filterFaq, foldTr } = await load('faq.ts');
  assert.equal(foldTr('İPTAL ıpek'), 'iptal ipek');
  const count = (q) => filterFaq(FAQ_GROUPS, q).reduce((n, g) => n + g.items.length, 0);
  assert.ok(count('iptal') > 0);
  assert.equal(count('IPTAL'), count('iptal'));
  assert.equal(count('İptal'), count('iptal'));
  assert.ok(count('otobüs') > 0);
  assert.equal(count('otobus'), count('otobüs'));
  assert.equal(count('zzzqqq'), 0);
  assert.equal(filterFaq(FAQ_GROUPS, '  ').length, FAQ_GROUPS.length);
});

test('FAQ states the product rules and has the points group', async () => {
  const { FAQ_GROUPS, filterFaq } = await load('faq.ts');
  const all = JSON.stringify(FAQ_GROUPS);
  assert.ok(all.includes('12 saat') && all.includes('6 ay') && all.includes('24 saat'));
  const points = FAQ_GROUPS.find(g => g.title === 'Puanlar');
  assert.ok(points && points.items.length >= 3);
  assert.ok(JSON.stringify(points).includes('100 puan') && JSON.stringify(points).includes('en fazla yarısı'));
  assert.ok(filterFaq(FAQ_GROUPS, 'PUAN').some(g => g.id === 'puanlar'));
});

const answer = (groups, q) => groups.flatMap(g => g.items).find(i => i.q === q)?.a ?? '';

test('FAQ facts of 31.12: flight cancel, check-in, split with a flight, support without an order', async () => {
  const { FAQ_GROUPS } = await load('faq.ts');
  const cancel = answer(FAQ_GROUPS, 'Uçuşu ne zaman iptal edebilirim?');
  assert.ok(!cancel.includes('24 saat öncesine kadar ücretsiz'), 'no blanket 24 h promise for every flight');
  assert.ok(cancel.includes('iptal koşulu teklifte ve siparişte yazar'));
  assert.ok(cancel.includes("Waylo'nun kendi uçuşlarını kalkıştan 24 saat öncesine kadar iptal edebilirsiniz."), 'own flights: package-booking cancellation.flight.free-hours-before 24');
  assert.ok(cancel.includes('havayolunun ücret kurallarına göre'));
  assert.ok(cancel.includes('Hizmet bedeli sizin iptalinizde iade edilmez'));
  const checkin = answer(FAQ_GROUPS, 'Uçuş için online check-in ne zaman açılır?');
  assert.ok(checkin.includes('kendi uçuşlarında') && checkin.includes('havayolunun sitesinden'));
  assert.ok(answer(FAQ_GROUPS, 'Arkadaşlarımla ödemeyi nasıl bölüşürüm?').includes('24 saat tutmadığı bir uçuş içeren sipariş bölüştürülemez'));
  assert.ok(answer(FAQ_GROUPS, 'Destek talebini nasıl açarım?').includes('sipariş vermeden önce de talep açabilirsiniz'));
  const all = JSON.stringify(FAQ_GROUPS);
  assert.ok(!/Duffel|INTERNAL|\u2013|\u2014/.test(all), 'no internal words, no dash characters');
  const page = await readFile(new URL('../src/app/(customer)/yardim/page.tsx', import.meta.url), 'utf8');
  assert.ok(page.includes('sipariş vermeden önce de talep açabilirsiniz') && !page.includes('Seyahatlerim sayfasından talep açabilir'));
});

test('web and app FAQ are the same facts', async () => {
  const web = (await load('faq.ts')).FAQ_GROUPS;
  const src = await readFile(new URL('../../mobile/src/features/help/faq.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const app = (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)).FAQ_GROUPS;
  const norm = (g) => JSON.stringify(g).replace(/Profil ekranındaki/g, 'Profil sayfasındaki').replace(/Sipariş ayrıntısında/g, 'Sipariş kartında');
  assert.equal(norm(app), norm(web));
});
