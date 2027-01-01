import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64').replace(/^/, '')}`);
}
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('admin document lists and the companies list ask one page and show Daha fazla göster', async () => {
  for (const [f, path] of [['hotel-documents', '/api/admin/hotel-documents?status='], ['bus-documents', '/api/admin/bus-documents'],
    ['car-documents', '/api/admin/car-documents']]) {
    const src = await read(`app/admin/${f}/page.tsx`);
    assert.match(src, /adminPage</, f);
    assert.ok(src.includes(path), f);
    assert.match(src, /<MoreRows shown=/, f);
  }
  const car = await read('app/admin/car-documents/page.tsx');
  assert.doesNotMatch(car, /getAdminCarDocuments\(\)/);
  assert.match(car, /adminPage<AdminCarDocument>\(listPath\(k\), 0, 1\)/);
  const orgs = await read('app/admin/organizations/page.tsx');
  assert.match(orgs, /adminApi\.organizationPage\(s, 0\)/);
  assert.match(orgs, /noun="işletme"/);
  const paging = await read('lib/admin-paging.ts');
  assert.match(paging, /page=\$\{page\}&size=\$\{size\}/);
});

test('pageCount words', async () => {
  const src = await readFile(new URL('../src/lib/admin-paging.ts', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('export function pageCount'));
  const js = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
  assert.deepEqual(m.pageCount(50, 120, 'belge'), { text: '120 belgenin 50 tanesi gösteriliyor', more: true });
  assert.deepEqual(m.pageCount(101, 101, 'işletme'), { text: '101 işletme', more: false });
  void load;
});

test('pageCount genitive for bildirim and talep', async () => {
  const src = await readFile(new URL('../src/lib/admin-paging.ts', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('export function pageCount'));
  const js = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
  assert.equal(m.pageCount(50, 120, 'talep').text, '120 talebin 50 tanesi gösteriliyor');
  assert.equal(m.pageCount(50, 812, 'bildirim').text, '812 bildirimin 50 tanesi gösteriliyor');
});
