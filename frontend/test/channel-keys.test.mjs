import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/channel-keys.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { keyFormErrors, permissionsText, lastUsedText, keyStatus, CHANNEL_PERMISSIONS } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('form needs a name and a permission', () => {
  assert.deepEqual(keyFormErrors('Program', ['RATES_READ']), {});
  assert.ok(keyFormErrors(' ', ['RATES_READ']).name);
  assert.ok(keyFormErrors('x', []).permissions);
});

test('texts', () => {
  assert.equal(CHANNEL_PERMISSIONS.length, 5);
  assert.equal(permissionsText(['RATES_READ', 'AVAILABILITY_READ']), 'Müsaitliği okuma, Fiyatları okuma');
  assert.equal(lastUsedText({ lastUsedAt: null }), 'Henüz kullanılmadı');
  assert.equal(keyStatus({ revokedAt: null }).label, 'Etkin');
  assert.match(keyStatus({ revokedAt: '2027-01-05T10:00:00Z' }).label, /^İptal edildi/);
});

test('the page never claims that a connection exists', async () => {
  const page = await readFile(new URL('../src/app/partner/channel/page.tsx', import.meta.url), 'utf8');
  assert.ok(!/bağlandı|bağlı\b/i.test(page));
});
