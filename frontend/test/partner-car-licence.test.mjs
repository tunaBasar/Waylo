import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Compile partner-car.ts, strip the api import, and import via data: URL (same pattern as order-banner.test.mjs).
const source = await readFile(new URL('../src/lib/partner-car.ts', import.meta.url), 'utf8');
const stripped = source.replace(/import \{[^}]+\} from '\.\/api';\n?/, '');
const { outputText } = ts.transpileModule(stripped, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const { formatDriverLicence, rentalStatusChip } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const base = { status: 'APPROVED', licenceClass: 'B', expiryDate: '2045-01-15', fullName: 'Test User' };

test('formatDriverLicence: verifiedAt instant shows its Istanbul calendar day (22:30Z is next day)', () => {
  // 22:30 UTC on 29.11 is 01:30 on 30.11 in Europe/Istanbul (UTC+3).
  const out = formatDriverLicence({ ...base, verifiedAt: '2026-11-29T22:30:00Z' });
  assert.equal(out, 'Ehliyet: Onaylı, B sınıfı, geçerlilik 15.01.2045 (doğrulandı 30.11.2026)');
});

test('formatDriverLicence: expiryDate stays a plain local date and verifiedAt is optional', () => {
  assert.equal(formatDriverLicence({ ...base, verifiedAt: null }), 'Ehliyet: Onaylı, B sınıfı, geçerlilik 15.01.2045');
  assert.equal(formatDriverLicence(null), 'Ehliyet bilgisi yok');
});

test('live run 31.12: a rental on a pending licence shows "Ehliyet bekleniyor" in the waiting colour, not a green "Onaylı"', () => {
  assert.deepEqual(rentalStatusChip({ status: 'CONFIRMED', driverLicence: { status: 'PENDING', licenceClass: '' } }), { label: 'Ehliyet bekleniyor', tone: 'warning' });
  assert.deepEqual(rentalStatusChip({ status: 'CONFIRMED', driverLicence: { ...base } }), { label: 'Onaylı', tone: 'success' });
  assert.deepEqual(rentalStatusChip({ status: 'CANCELLED', driverLicence: null }), { label: 'İptal edildi', tone: 'error' });
});
