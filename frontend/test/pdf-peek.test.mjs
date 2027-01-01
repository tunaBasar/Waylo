import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import test from 'node:test';
import ts from 'typescript';

async function mod() {
  const src = await readFile(new URL('../src/lib/pdf-peek.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}

test('the seed PDF has one page and its text reads back (hog 01.01.2027)', async () => {
  const m = await mod();
  const pdf = execFileSync('python3', [new URL('../../scripts/sample_pdf.py', import.meta.url).pathname, 'Waylo', 'ÖRNEK BELGE', 'Vergi (no) 123']);
  const p = await m.peekPdf(new Uint8Array(pdf));
  assert.equal(p.pages, 1);
  assert.deepEqual(p.text, ['Waylo', 'ÖRNEK BELGE', 'Vergi (no) 123']);
  assert.equal(p.jpeg, null);
});

test('the old seed file without a page counts 0 pages', async () => {
  const m = await mod();
  const old = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1');
  assert.equal((await m.peekPdf(new Uint8Array(old))).pages, 0);
  assert.equal(m.pdfPageCount('<</Type/Pages/Kids[3 0 R]>> <</Type /Page/Parent 2 0 R>>'), 1);
});

test('FlateDecode text and a scanned JPEG are read', async () => {
  const m = await mod();
  const content = deflateSync(Buffer.from('BT /F1 12 Tf [(Vergi ) -20 (levhas) 253 (\\375)] TJ ET', 'latin1'));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n3 0 obj<</Type/Page>>endobj\n4 0 obj<</Length ' + content.length + '/Filter/FlateDecode>>stream\n', 'latin1'),
    content, Buffer.from('\nendstream endobj\n5 0 obj<</Type/XObject/Subtype/Image/Filter/DCTDecode/Length 9>>stream\n', 'latin1'),
    jpeg, Buffer.from('\nendstream endobj\n%%EOF\n', 'latin1'),
  ]);
  const p = await m.peekPdf(new Uint8Array(pdf));
  assert.equal(p.pages, 1);
  assert.equal(p.text[0].startsWith('Vergi levhas'), true);
  assert.deepEqual([...p.jpeg.subarray(0, 2)], [0xff, 0xd8]);
});
