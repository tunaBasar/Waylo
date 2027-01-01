import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = (await readFile(new URL('../src/lib/hotel-documents.ts', import.meta.url), 'utf8'))
  .replace(/^import \{ api, ApiError \} from '\.\/api';$/m,
    'const api = {}; class ApiError extends Error { constructor(m, s, c) { super(m); this.status = s; this.code = c; } } globalThis.TestApiError = ApiError;');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const H = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('labels use the contract wording with Turkish letters', () => {
  assert.equal(H.HOTEL_DOC_LABEL.TAX_CERTIFICATE, 'Vergi levhası');
  assert.equal(H.HOTEL_DOC_LABEL.TOURISM_CERTIFICATE, 'Turizm işletmesi belgesi (Kültür ve Turizm Bakanlığı)');
  assert.match(H.TOURISM_CERTIFICATE_HINT, /^Basit konaklama turizm işletmesi belgesi de kabul edilir\./);
  assert.match(H.TOURISM_CERTIFICATE_HINT, /yasa bunu zorunlu tutar\.$/);
  assert.match(H.ADMIN_CHECK_HINT, /Turizm İşletme Belgeli Tesis Sorgulama/);
  assert.equal(H.DOCUMENTS_MISSING_MESSAGE, 'Siteye koymak için belgelerinizin onaylanması gerekiyor.');
});

test('every requirement state has a label and a tone', () => {
  for (const s of ['APPROVED', 'PENDING', 'EXPIRED', 'REJECTED', 'MISSING']) {
    assert.ok(H.REQUIREMENT_STATE_LABEL[s], s);
    assert.ok(H.REQUIREMENT_STATE_TONE[s], s);
  }
  assert.equal(H.REQUIREMENT_STATE_TONE.APPROVED, 'success');
  assert.equal(H.REQUIREMENT_STATE_TONE.MISSING, 'neutral');
});

test('requirementTitle names the hotel for the tourism certificate only', () => {
  assert.equal(H.requirementTitle({ type: 'TAX_CERTIFICATE', hotelName: null }), 'Vergi levhası');
  assert.equal(H.requirementTitle({ type: 'TOURISM_CERTIFICATE', hotelName: 'Beta' }),
    'Turizm işletmesi belgesi (Kültür ve Turizm Bakanlığı), Beta');
});

test('upload is offered for missing, rejected and expired documents only', () => {
  assert.equal(H.canUploadFor('MISSING'), true);
  assert.equal(H.canUploadFor('REJECTED'), true);
  assert.equal(H.canUploadFor('EXPIRED'), true);
  assert.equal(H.canUploadFor('PENDING'), false);
  assert.equal(H.canUploadFor('APPROVED'), false);
});

test('approvedCount and missingRequirementNames', () => {
  const reqs = [
    { type: 'TAX_CERTIFICATE', hotelName: null, state: 'APPROVED' },
    { type: 'TOURISM_CERTIFICATE', hotelName: 'Beta', state: 'PENDING' },
    { type: 'TOURISM_CERTIFICATE', hotelName: 'Gamma', state: 'MISSING' },
  ];
  assert.equal(H.approvedCount(reqs), 1);
  assert.equal(H.missingRequirementNames(reqs).length, 1);
  assert.equal(H.inReviewRequirementNames(reqs).length, 1);
});

test('validateHotelDocumentUpload mirrors the backend rules', () => {
  const ok = { type: 'TAX_CERTIFICATE', documentNumber: '123', hotelId: null, hasFile: true };
  assert.equal(H.validateHotelDocumentUpload(ok), null);
  assert.ok(H.validateHotelDocumentUpload({ ...ok, hasFile: false }));
  assert.ok(H.validateHotelDocumentUpload({ ...ok, documentNumber: '   ' }));
  assert.ok(H.validateHotelDocumentUpload({ ...ok, documentNumber: 'x'.repeat(101) }));
  assert.ok(H.validateHotelDocumentUpload({ ...ok, type: 'TOURISM_CERTIFICATE' }));
  assert.equal(H.validateHotelDocumentUpload({ ...ok, type: 'TOURISM_CERTIFICATE', hotelId: 'h1', documentNumber: '2019/48-1234, Sınıf: Pansiyon' }), null);
});

test('isDocumentsMissing matches only 409 DOCUMENTS_MISSING', () => {
  const E = globalThis.TestApiError;
  assert.equal(H.isDocumentsMissing(new E('x', 409, 'DOCUMENTS_MISSING')), true);
  assert.equal(H.isDocumentsMissing(new E('x', 409, 'HOTEL_INCOMPLETE')), false);
  assert.equal(H.isDocumentsMissing(new E('x', 403, 'DOCUMENTS_MISSING')), false);
  assert.equal(H.isDocumentsMissing(new Error('DOCUMENTS_MISSING')), false);
});

test('formatDocDate and certificateLine', () => {
  assert.equal(H.formatDocDate('2026-12-03'), '03.12.2026');
  assert.equal(H.formatDocDate('2026-12-02T22:30:00Z'), '03.12.2026');
  assert.equal(H.formatDocDate(null), '');
  assert.equal(H.formatDocDate('garbage'), '');
  assert.equal(H.certificateLine('12345'), 'Kültür ve Turizm Bakanlığı belge no: 12345');
  assert.equal(H.certificateLine(null), null);
  assert.equal(H.certificateLine('  '), null);
});
