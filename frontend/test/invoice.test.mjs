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

const VALID = { title: 'Örnek A.Ş.', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Moda Cad. 1', email: 'a@b.co' };
const EMPTY = { title: '', taxOffice: '', taxNumber: '', address: '', email: '' };
const noErr = () => ({ message: null, field: null });

test('pay gate: unsaved and valid Kurumsal data is saved before the payment', async () => {
  const { runInvoiceGate, invoiceNeedsSave } = await load();
  const sent = [];
  const s = { kind: 'COMPANY', storedKind: 'PERSONAL', saved: false, form: VALID, saveNext: true };
  assert.equal(invoiceNeedsSave(s), true);
  const out = await runInvoiceGate(s, async b => { sent.push(b); }, noErr);
  assert.deepEqual(out, { ok: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'COMPANY');
  assert.equal(sent[0].taxNumber, '1234567890');
  assert.equal(sent[0].saveForNext, true);
});

test('pay gate: unsaved and a wrong tax number stops the payment with the field error, nothing is sent', async () => {
  const { runInvoiceGate } = await load();
  let calls = 0;
  const out = await runInvoiceGate({ kind: 'COMPANY', storedKind: 'PERSONAL', saved: false, form: { ...VALID, taxNumber: '1234567891' }, saveNext: false },
    async () => { calls++; }, noErr);
  assert.equal(out.ok, false);
  assert.match(out.errors.taxNumber, /10 haneli/);
  assert.equal(calls, 0);
});

test('pay gate: an empty Kurumsal form stops with the choose-or-fill text; a failed save stops too', async () => {
  const { runInvoiceGate, INVOICE_EMPTY_COMPANY } = await load();
  const empty = await runInvoiceGate({ kind: 'COMPANY', storedKind: null, saved: false, form: EMPTY, saveNext: true }, async () => {}, noErr);
  assert.deepEqual(empty, { ok: false, message: INVOICE_EMPTY_COMPANY, errors: {} });
  assert.equal(INVOICE_EMPTY_COMPANY, 'Fatura bilgilerini doldurun veya Bireysel seçin.');
  const failed = await runInvoiceGate({ kind: 'COMPANY', storedKind: null, saved: false, form: VALID, saveNext: true },
    async () => { throw new Error('x'); }, () => ({ message: 'Sunucu hatası', field: 'taxNumber' }));
  assert.equal(failed.ok, false);
  assert.equal(failed.message, 'Sunucu hatası');
  assert.ok(failed.errors.taxNumber);
});

test('pay gate: saved data and Bireysel pass without a request; Bireysel over a stored Kurumsal saves Bireysel', async () => {
  const { runInvoiceGate } = await load();
  let calls = 0;
  const put = async () => { calls++; };
  assert.deepEqual(await runInvoiceGate({ kind: 'COMPANY', storedKind: 'COMPANY', saved: true, form: VALID, saveNext: true }, put, noErr), { ok: true });
  assert.deepEqual(await runInvoiceGate({ kind: 'PERSONAL', storedKind: 'PERSONAL', saved: false, form: EMPTY, saveNext: true }, put, noErr), { ok: true });
  assert.equal(calls, 0);
  const sent = [];
  assert.deepEqual(await runInvoiceGate({ kind: 'PERSONAL', storedKind: 'COMPANY', saved: false, form: VALID, saveNext: true }, async b => { sent.push(b); }, noErr), { ok: true });
  assert.deepEqual(sent, [{ kind: 'PERSONAL' }]);
});
