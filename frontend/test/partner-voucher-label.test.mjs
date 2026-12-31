import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/partner-voucher-label.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { voucherChipText } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('a voucher for 20.01. says so on 01.01., like the scan', () => {
  assert.equal(voucherChipText('ACTIVE', 'Kullanılmadı', '2027-01-20', '2027-01-01'), 'Voucher: 20.01.2027 itibarıyla geçerli');
  assert.equal(voucherChipText('ACTIVE', 'Kullanılmadı', '2027-01-01', '2027-01-01'), 'Voucher: Kullanılmadı');
  assert.equal(voucherChipText('REDEEMED', 'Kullanıldı', '2027-01-20', '2027-01-01'), 'Voucher: Kullanıldı');
  // a car pick-up at 23:30 UTC is the next Istanbul day
  assert.equal(voucherChipText('ACTIVE', 'Kullanılmadı', '2027-01-04T22:30:00Z', '2027-01-01'), 'Voucher: 05.01.2027 itibarıyla geçerli');
});
