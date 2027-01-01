import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/voucher.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const ID = '123e4567-e89b-12d3-a456-426614174000';
const CODE = 'AbCdEfGhIjKlMnOpQrStUv';

test('parses a valid payload and trims whitespace', () => {
  assert.deepEqual(m.parseVoucherPayload(`  WAYLO1:${ID}:${CODE}\n`), { voucherId: ID, code: CODE });
});

test('rejects malformed payloads', () => {
  for (const bad of [
    '', null, undefined, 'hello', `WAYLO2:${ID}:${CODE}`, `waylo1:${ID}:${CODE}`,
    `WAYLO1:${ID}`, `WAYLO1:${ID}:${CODE}:x`, `WAYLO1:not-a-uuid:${CODE}`,
    `WAYLO1:${ID}:short`, `WAYLO1:${ID}:${CODE}!`, `WAYLO1:${ID}:${CODE}extra`,
  ]) {
    assert.equal(m.parseVoucherPayload(bad), null, String(bad));
  }
});

test('maps error codes to Turkish messages with fallback', () => {
  for (const c of ['INVALID_VOUCHER', 'WRONG_SUPPLIER', 'NOT_YET_VALID', 'EXPIRED', 'VOID', 'ALREADY_REDEEMED']) {
    assert.notEqual(m.redeemErrorMessage(c), 'Kod okutulamadı.', c);
  }
  assert.equal(m.redeemErrorMessage('SOMETHING_ELSE'), 'Kod okutulamadı.');
  assert.equal(m.redeemErrorMessage(null, 'x'), 'x');
});

test('NOT_YET_VALID shows the validFrom date in Istanbul time', () => {
  assert.equal(m.redeemErrorMessage('NOT_YET_VALID', 'x', { validFrom: '2026-11-27T21:00:00Z' }), 'Bu kod 28.11.2026 00:00 itibarıyla geçerli olur.');
  assert.equal(m.redeemErrorMessage('NOT_YET_VALID', 'x', {}), 'Bu rezervasyonun kodu henüz geçerli değil.');
  assert.equal(m.redeemErrorMessage('NOT_YET_VALID', 'x', { validFrom: 'bad' }), 'Bu rezervasyonun kodu henüz geçerli değil.');
});
test('z1/z2-2: a wrong code names what the desk looks for, no "kupon" left', () => {
  assert.equal(m.redeemErrorMessage('INVALID_VOUCHER', 'x', null, 'BUS'), 'Bu kodla bilet bulunamadı, kodu kontrol edin.');
  assert.equal(m.redeemErrorMessage('INVALID_VOUCHER', 'x', null, 'CAR_RENTAL'), 'Bu kodla rezervasyon bulunamadı, kodu kontrol edin.');
  for (const c of ['INVALID_VOUCHER', 'WRONG_SUPPLIER', 'NOT_YET_VALID', 'EXPIRED', 'VOID', 'ALREADY_REDEEMED', 'FORBIDDEN']) {
    assert.doesNotMatch(m.redeemErrorMessage(c), /kupon/i, c);
  }
});
