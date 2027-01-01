import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// #e15fcad9: a failed special request save after the order is told to the customer in every caller, web and app.
const read = p => readFile(new URL(p, import.meta.url), 'utf8');

test('every caller of sendSpecialRequests shows SPECIAL_SAVE_FAILED when it returns false', async () => {
  for (const p of ['../src/app/(customer)/quotes/[id]/page.tsx', '../src/app/(customer)/cart/page.tsx', '../src/app/(customer)/bus/page.tsx',
    '../src/app/(customer)/vehicles/page.tsx', '../../mobile/src/app/(tabs)/cart.tsx', '../../mobile/src/app/quote/[id].tsx']) {
    const s = await read(p);
    const calls = s.match(/sendSpecialRequests\(/g) ?? [];
    const told = s.match(/if \(!\(await sendSpecialRequests\([^\n]*SPECIAL_SAVE_FAILED/g) ?? [];
    assert.equal(told.length, calls.length, p);
    assert.ok(told.length >= 1, p);
  }
});

test('the sentence is formal, says the order exists and where to enter the names, with an English entry in both files', async () => {
  const web = await read('../src/lib/special-requests.ts');
  const text = /SPECIAL_SAVE_FAILED = '([^']+)'/.exec(web)[1];
  assert.match(text, /Siparişiniz oluşturuldu/);
  assert.match(text, /sipariş sayfasından girin/);
  assert.ok(JSON.parse(await read('../src/locales/en.json'))[text]);
  assert.ok(JSON.parse(await read('../../mobile/src/locales/en.json'))[text]);
  assert.match(await read('../../mobile/src/features/specialRequests/specialRequests.ts'), new RegExp(text.slice(0, 40)));
});
