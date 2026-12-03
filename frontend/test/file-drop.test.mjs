import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/file-drop.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const F = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const file = (name, size, type) => ({ name, size, type });

test('accepts PDF, JPEG and PNG up to 10 MB', () => {
  assert.equal(F.validateDropFile(file('a.pdf', 1000, 'application/pdf')), null);
  assert.equal(F.validateDropFile(file('a.jpg', 1000, 'image/jpeg')), null);
  assert.equal(F.validateDropFile(file('a.png', 10 * 1024 * 1024, 'image/png')), null);
});

test('refuses empty, too large and other file types with a Turkish message', () => {
  assert.equal(F.validateDropFile(file('a.pdf', 0, 'application/pdf')), 'Dosya boş.');
  assert.match(F.validateDropFile(file('a.pdf', 10 * 1024 * 1024 + 1, 'application/pdf')), /en fazla 10,0 MB/);
  assert.match(F.validateDropFile(file('a.exe', 10, 'application/x-msdownload')), /PDF, JPG veya PNG/);
  assert.match(F.validateDropFile(file('a.gif', 10, 'image/gif')), /PDF, JPG veya PNG/);
});

test('falls back to the extension when the browser gives no type', () => {
  assert.equal(F.validateDropFile(file('SCAN.PDF', 10, '')), null);
  assert.ok(F.validateDropFile(file('scan.txt', 10, '')));
});

test('formatFileSize uses B, KB and MB with a decimal comma', () => {
  assert.equal(F.formatFileSize(512), '512 B');
  assert.equal(F.formatFileSize(640 * 1024), '640 KB');
  assert.equal(F.formatFileSize(1.2 * 1024 * 1024), '1,2 MB');
});

test('isImageFile is true for JPEG, PNG and WebP, false for PDF', () => {
  assert.equal(F.isImageFile({ type: 'image/png' }), true);
  assert.equal(F.isImageFile({ type: 'image/webp' }), true);
  assert.equal(F.isImageFile({ type: 'application/pdf' }), false);
});

test('accept narrows what the tile takes and names it in the error', () => {
  assert.equal(F.validateDropFile(file('a.pdf', 10, 'application/pdf'), F.FILE_DROP_MAX_BYTES, F.IMAGE_JPG_PNG_ACCEPT), 'Yalnızca JPG veya PNG yükleyebilirsiniz.');
  assert.equal(F.validateDropFile(file('a.png', 10, 'image/png'), F.FILE_DROP_MAX_BYTES, F.IMAGE_JPG_PNG_ACCEPT), null);
  assert.equal(F.validateDropFile(file('a.webp', 10, 'image/webp'), 5 * 1024 * 1024, F.PHOTO_ACCEPT), null);
  assert.equal(F.validateDropFile(file('a.webp', 10, 'image/webp')), 'Yalnızca PDF, JPG veya PNG yükleyebilirsiniz.');
  assert.match(F.validateDropFile(file('a.jpg', 5 * 1024 * 1024 + 1, 'image/jpeg'), 5 * 1024 * 1024, F.PHOTO_ACCEPT), /en fazla 5,0 MB/);
});

test('extension fallback follows the accept list', () => {
  assert.equal(F.validateDropFile(file('x.WEBP', 10, ''), F.FILE_DROP_MAX_BYTES, F.PHOTO_ACCEPT), null);
  assert.ok(F.validateDropFile(file('x.webp', 10, ''), F.FILE_DROP_MAX_BYTES, F.IMAGE_JPG_PNG_ACCEPT));
  assert.ok(F.validateDropFile(file('x.pdf', 10, ''), F.FILE_DROP_MAX_BYTES, F.PHOTO_ACCEPT));
});

test('default hint matches the constant, other accepts derive their own', () => {
  assert.equal(F.dropHint(), F.FILE_DROP_HINT);
  assert.equal(F.dropHint(F.IMAGE_JPG_PNG_ACCEPT), 'JPG, PNG, en fazla 10 MB');
  assert.equal(F.dropHint(F.PHOTO_ACCEPT, 5 * 1024 * 1024), 'JPG, PNG, WebP, en fazla 5 MB');
  assert.equal(F.acceptSentence(F.PHOTO_ACCEPT), 'JPG, PNG veya WebP');
});
