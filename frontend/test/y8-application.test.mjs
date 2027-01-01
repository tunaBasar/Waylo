import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (p, swap = s => s) => {
  const src = ts.transpileModule(swap(await readFile(new URL(p, import.meta.url), 'utf8')),
    { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
};
const docs = await load('../src/lib/hotel-documents.ts', s => s.replace("import { api, ApiError } from './api';", 'const api = {}; class ApiError {}'));
const tax = await load('../src/lib/tax-number-hint.ts');
const help = await load('../src/lib/partner-help.ts');

test('y8: the tourism number needs year, number and class, said while typing', () => {
  assert.equal(docs.tourismNumberProblem(''), null);
  assert.match(docs.tourismNumberProblem('48-1234'), /Eksik: belge yılı, sınıfı/);
  assert.equal(docs.tourismNumberProblem('2019/48-1234 Sınıf: Pansiyon'), null);
  assert.equal(docs.tourismNumberProblem(docs.TOURISM_NUMBER_EXAMPLE), null);
  assert.match(docs.TOURISM_NUMBER_HELP, /Belge Tarihi ve No/);
  assert.ok(docs.validateHotelDocumentUpload({ type: 'TOURISM_CERTIFICATE', documentNumber: '48-1234', hotelId: 'h', hasFile: true }));
});

test('y8: the vergi levhası number is asked once and fills the payout form', () => {
  assert.deepEqual(tax.numbersFromTaxDocument('12345678901'), { identityNumber: '12345678901' });
  assert.deepEqual(tax.numbersFromTaxDocument('123 456 7890'), { taxNumber: '1234567890' });
  assert.deepEqual(tax.numbersFromTaxDocument('abc'), {});
});

test('D137 item 7: business help covers the five parts and promises no reply time', () => {
  const all = help.businessHelp().map(i => `${i.q} ${i.a}`).join(' ');
  for (const w of ['Başvuru', 'Oda ekle', 'Kapat', 'Paramı', 'iptal']) assert.ok(all.includes(w), w);
  assert.doesNotMatch(all, /saat içinde|gün içinde yanıt|iş günü içinde (cevap|yanıt)/);
  assert.equal(help.BUSINESS_HELP_HREF, '/yardim#isletmeler');
});
