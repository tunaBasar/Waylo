import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/invoice.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const OK = { title: ' Örnek  Turizm A.Ş. ', taxOffice: 'Kadıköy', taxNumber: '123 456 7890', address: 'Moda Cad. 1, Kadıköy', email: 'Muhasebe@Ornek.com.tr' };

test('company 10 digits and sole trader 11 digits, both with checksum (same vectors as the server)', async () => {
  const { isValidInvoiceTaxNumber } = await load();
  assert.equal(isValidInvoiceTaxNumber('1234567890'), true);
  assert.equal(isValidInvoiceTaxNumber('4840847211'), true);
  assert.equal(isValidInvoiceTaxNumber('1234567891'), false);
  assert.equal(isValidInvoiceTaxNumber('10000000146'), true);
  assert.equal(isValidInvoiceTaxNumber('10000000147'), false);
  assert.equal(isValidInvoiceTaxNumber('123456789'), false);
  assert.equal(isValidInvoiceTaxNumber('01234567890'), false);
});

test('a valid form is trimmed and normalized', async () => {
  const { validateInvoice } = await load();
  const { values, errors } = validateInvoice(OK);
  assert.deepEqual(errors, {});
  assert.deepEqual(values, { title: 'Örnek Turizm A.Ş.', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Moda Cad. 1, Kadıköy', email: 'muhasebe@ornek.com.tr' });
});

test('every wrong field gets its own Turkish text and no values', async () => {
  const { validateInvoice } = await load();
  const { values, errors } = validateInvoice({ title: 'A', taxOffice: '', taxNumber: '1234567891', address: 'kısa', email: 'x@y' });
  assert.equal(values, null);
  assert.deepEqual(Object.keys(errors).sort(), ['address', 'email', 'taxNumber', 'taxOffice', 'title']);
  assert.match(errors.taxNumber, /10 haneli/);
});

test('lines list only company data, the server field from details maps back', async () => {
  const { invoiceLines, invoiceErrorField } = await load();
  assert.deepEqual(invoiceLines({ kind: 'PERSONAL' }), []);
  const lines = invoiceLines({ kind: 'COMPANY', title: 'Örnek', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Moda', email: 'a@b.co' });
  assert.equal(lines.length, 5);
  assert.equal(lines[2].label, 'Vergi numarası');
  assert.equal(invoiceErrorField({ field: 'taxNumber' }), 'taxNumber');
  assert.equal(invoiceErrorField({ field: 'other' }), null);
  assert.equal(invoiceErrorField(null), null);
});
