import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// SHORT-CODE-CONTRACT (D140): display, twin with the app, the redeem pre-check and where the code is shown or typed.
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');
async function load(p) {
  const js = ts.transpileModule(await read(p), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}

test('ABCD-EFGH display, nothing for a missing or foreign value', async () => {
  const { formatShortCode } = await load('lib/short-code.ts');
  assert.equal(formatShortCode('AB23CD45'), 'AB23-CD45');
  assert.equal(formatShortCode(null), null);
  assert.equal(formatShortCode('AB23CD4O'), null);
});

test('the app keeps the same helper', async () => {
  assert.equal(await read('lib/short-code.ts'), await readFile(new URL('../../mobile/src/features/orders/shortCode.ts', import.meta.url), 'utf8'));
});

test('the redeem pre-check takes the QR payload and the short code in any case with a dash', async () => {
  const voucher = await load('lib/voucher.ts');
  const pre = ts.transpileModule((await read('lib/voucher-redeem.ts')).replace(/^import .*$/gm, ''), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  globalThis.parseVoucherPayload = voucher.parseVoucherPayload;
  const m = await import(`data:text/javascript;base64,${Buffer.from('const parseVoucherPayload = globalThis.parseVoucherPayload;\n' + pre).toString('base64')}`);
  assert.equal(m.isRedeemCode('ab23-cd45'), true);
  assert.equal(m.isRedeemCode(' AB23 CD45 '), true);
  assert.equal(m.isRedeemCode('AB23CD4O'), false);
  assert.equal(m.isRedeemCode('WAYLO1:123'), false);
  assert.equal(voucher.redeemErrorMessage('AMBIGUOUS_CODE'), 'Bu kısa kod birden fazla rezervasyona uyuyor, QR kodu okutun.');
});

test('shown under the QR (order page, booking document) and typed on scan, boarding and car card', async () => {
  assert.match(await read('app/(customer)/orders/page.tsx'), /t\('Kısa kod: \{code\}'/);
  assert.match(await read('lib/booking-document.ts'), /Kısa kod: \{code\}/);
  assert.match(await read('app/partner/redeem/page.tsx'), /QR kodu okutun veya kısa kodu yazın/);
  assert.match(await read('app/partner/bus/boarding/page.tsx'), /<CodeBoarding orgId=/);
  assert.match(await read('app/partner/car/rentals/page.tsx'), /<HandOverButton /);
});
