import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/share.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { hotelShareUrl, hotelShareData, shareOrCopy } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const data = { title: 'Otel, Ankara', text: 'Otel, Ankara', url: 'https://w.example.com/hotels/h1' };

test('share url is the plain hotel page, stable and encoded', () => {
  assert.equal(hotelShareUrl('https://w.example.com/', 'h1'), 'https://w.example.com/hotels/h1');
  assert.equal(hotelShareUrl('http://localhost:3000', 'a b'), 'http://localhost:3000/hotels/a%20b');
});

test('share data: title with city, no city when missing', () => {
  assert.deepEqual(hotelShareData('https://w.example.com', { id: 'h1', name: 'Otel', city: 'Ankara' }), data);
  assert.equal(hotelShareData('https://w.example.com', { id: 'h1', name: 'Otel', city: null }).title, 'Otel');
});

test('shareOrCopy: navigator.share first', async () => {
  let got = null;
  assert.equal(await shareOrCopy({ share: async d => { got = d; }, writeText: async () => { throw new Error('unused'); } }, data), 'shared');
  assert.deepEqual(got, data);
});

test('shareOrCopy: dismissed share sheet is cancelled, nothing copied', async () => {
  const abort = Object.assign(new Error('x'), { name: 'AbortError' });
  let copied = false;
  assert.equal(await shareOrCopy({ share: async () => { throw abort; }, writeText: async () => { copied = true; } }, data), 'cancelled');
  assert.equal(copied, false);
});

test('shareOrCopy: falls back to the clipboard, then to manual', async () => {
  let text = null;
  assert.equal(await shareOrCopy({ writeText: async t => { text = t; } }, data), 'copied');
  assert.equal(text, data.url);
  assert.equal(await shareOrCopy({ share: async () => { throw new Error('boom'); }, writeText: async t => { text = t; } }, data), 'copied');
  assert.equal(await shareOrCopy({ writeText: async () => { throw new Error('denied'); } }, data), 'manual');
  assert.equal(await shareOrCopy({}, data), 'manual');
});
