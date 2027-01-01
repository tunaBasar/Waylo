import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const R = await load('../src/lib/admin-review.ts');
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('the review says whether a number is a 10 digit VKN or the 11 digit T.C. number of a sole trader', () => {
  // 10000000146 is the well known valid test TCKN
  assert.equal(R.taxNumberKind('10000000146').tone, 'ok');
  assert.match(R.taxNumberKind('10000000146').text, /^T\.C\. kimlik numarası \(11 hane\): şahıs işletmesinin/);
  const vkn = [...'0123456789'].map(c => `123456789${c}`).find(v => R.validVkn(v));
  assert.equal(R.taxNumberKind(vkn).text, 'Vergi kimlik numarası (10 hane)');
  assert.equal(R.taxNumberKind(vkn).tone, 'ok');
  const badVkn = [...'0123456789'].map(c => `123456789${c}`).find(v => !R.validVkn(v));
  assert.match(R.taxNumberKind(badVkn).text, /^10 hane, ancak vergi/);
  assert.match(R.taxNumberKind('12345678901').text, /^11 hane, ancak T\.C\./);
  assert.match(R.taxNumberKind('123').text, /\(3 karakter\)$/);
  assert.equal(R.taxNumberKind(''), null);
  assert.equal(R.taxNumberKind(' 100 000 001 46 ').tone, 'ok');
});

test('the number note shows the kind and asks the agency documents too; it sits under every tax certificate list', async () => {
  const note = await read('components/admin/NumberUsageNote.tsx');
  assert.match(note, /taxNumberKind\(number\)/);
  assert.match(note, /adminTourApi\.documents\(\)/);
  assert.match(note, /d\.type === 'TAX_CERTIFICATE'/);
  for (const f of ['hotel-documents', 'car-documents', 'bus-documents', 'tours']) {
    assert.match(await read(`app/admin/${f}/page.tsx`), /TAX_CERTIFICATE'[^\n]*\n?[^\n]*<NumberUsageNote number=/, f);
  }
  const orgs = await read('app/admin/organizations/page.tsx');
  assert.match(orgs, /adminTourApi\.documents\(\)\.then/);
  assert.match(orgs, /taxNumberKind\(taxNumbers\[o\.id\]\)/);
  assert.match(orgs, /'vergi levhası henüz yüklenmedi'/);
});
