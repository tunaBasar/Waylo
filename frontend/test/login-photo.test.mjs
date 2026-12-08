import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

let seq = 0;
async function load(file, strip = s => s) {
  const source = strip(await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${seq++}`);
}

const photo = await load('login-photo.ts', s => s.replace(/import \{ creditText \} from '\.\/hotel-media';\n/,
  "const creditText = c => { const t = (c ?? '').trim(); return t ? `Fotoğraf: ${t}` : null; };\n"));

test('login photo caption shows author and licence', () => {
  assert.equal(photo.loginPhotoCaption(), 'Fotoğraf: Feridun F. Alkaya · CC0 1.0 · Wikimedia Commons');
});

test('login photo file exists in public and has a licence record in the hotel manifest', async () => {
  await readFile(new URL(`../public${photo.LOGIN_PHOTO.src}`, import.meta.url));
  const manifest = await readFile(new URL('../../scripts/demo-media/hotels/CREDITS.md', import.meta.url), 'utf8');
  assert.match(manifest, /Feridun F\. Alkaya, CC0 1\.0/);
});

test('auth pages use a photo, no video element or travel-*.mp4 reference remains', async () => {
  const files = ['components/PhotoBackground.tsx', 'app/login/page.tsx', 'app/register/page.tsx', 'app/verify/page.tsx',
    'app/verify-email-sent/page.tsx', 'app/forgot-password/page.tsx', 'app/reset-password/page.tsx'];
  for (const f of files) {
    const src = await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /<video|travel-\d\.mp4|VideoBackground/, f);
  }
  const bg = await readFile(new URL('../src/components/PhotoBackground.tsx', import.meta.url), 'utf8');
  assert.match(bg, /loginPhotoCaption\(\)/);
});
