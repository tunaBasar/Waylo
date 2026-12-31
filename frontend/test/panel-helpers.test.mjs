import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(file) {
  const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const labels = await load('panel-labels.ts');
const bulk = await load('calendar-bulk.ts');
const errors = await load('panel-errors.ts');

test('labelOf: known code gets its label, unknown or empty one "Bilinmiyor" (4.4)', () => {
  const map = { APPROVED: 'Onaylandı' };
  assert.equal(labels.labelOf(map, 'APPROVED'), 'Onaylandı');
  assert.equal(labels.labelOf(map, 'SOMETHING'), 'Bilinmiyor');
  assert.equal(labels.labelOf(map, ''), 'Bilinmiyor');
  assert.equal(labels.labelOf(map, null), 'Bilinmiyor');
  assert.equal(labels.labelOf(map, 'toString'), 'Bilinmiyor');
});

test('categoryGearboxLabel never prints ECONOMY / MANUAL (4.4)', () => {
  const cat = { ECONOMY: 'Ekonomik' };
  const gear = { MANUAL: 'Manuel' };
  assert.equal(labels.categoryGearboxLabel(cat, gear, 'ECONOMY', 'MANUAL'), 'Ekonomik / Manuel');
  assert.equal(labels.categoryGearboxLabel(cat, gear, 'LUXURY', 'MANUAL'), 'Bilinmiyor / Manuel');
});

test('publication request statuses are translated', () => {
  assert.equal(labels.labelOf(labels.PUBLICATION_REQUEST_STATUS_LABEL, 'APPROVED'), 'Onaylandı');
  assert.equal(labels.labelOf(labels.PUBLICATION_REQUEST_STATUS_LABEL, 'WITHDRAWN'), 'Geri çekildi');
});

test('splitDocumentBanner: uploaded documents leave the missing list (4.5)', () => {
  const docs = [
    { type: 'TAX_CERTIFICATE', status: 'PENDING', validUntil: null },
    { type: 'RENTAL_AUTHORIZATION', status: 'REJECTED', validUntil: null },
    { type: 'IDENTITY_DOCUMENT', status: 'PENDING', validUntil: '2026-01-01' },
  ];
  const r = labels.splitDocumentBanner(['TAX_CERTIFICATE', 'RENTAL_AUTHORIZATION', 'IDENTITY_DOCUMENT', 'OTHER'], docs, '2026-12-31');
  assert.deepEqual(r.inReview, ['TAX_CERTIFICATE']);
  assert.deepEqual(r.missing, ['RENTAL_AUTHORIZATION', 'IDENTITY_DOCUMENT', 'OTHER']);
  // an APPROVED document the server still lists as missing is not "in review"
  const approved = labels.splitDocumentBanner(['TRANSPORT_AUTHORIZATION'], [{ type: 'TRANSPORT_AUTHORIZATION', status: 'APPROVED', validUntil: null }], '2026-12-31');
  assert.deepEqual(approved, { missing: ['TRANSPORT_AUTHORIZATION'], inReview: [] });
  assert.equal(labels.inReviewDocumentsText(['Vergi levhası', 'Yetki belgesi']), 'İncelemede: Vergi levhası, Yetki belgesi');
});

test('friendlyFieldError hides server field names (4.2, 4.8)', () => {
  assert.equal(errors.friendlyFieldError('stops[2].departureOffsetMinutes: must be >= 0'), '3. durak: saatleri kontrol edin.');
  assert.equal(errors.friendlyFieldError('plateNumber: already used'), 'Plaka: already used');
  assert.equal(errors.friendlyFieldError('maxAdults: must be at least 1'), 'Yetişkin sayısı: must be at least 1');
  assert.equal(errors.friendlyFieldError('unknownField: text'), 'text');
  assert.equal(errors.friendlyFieldError('Bus is not active'), 'Bus is not active');
});

test('bulk closing plan: range rules (4.7)', () => {
  assert.equal(bulk.bulkRangeDays('2027-01-01', '2027-03-31'), 90);
  assert.equal(bulk.bulkRangeDays('2027-01-01', '2027-01-01'), 1);
  assert.equal(bulk.bulkRangeDays('2027-01-01', '2028-01-01'), 366);
  assert.equal(bulk.bulkRangeDays('2027-01-01', '2028-01-02'), null); // 367 days
  assert.equal(bulk.bulkRangeDays('2027-01-01', '2027-12-31'), 365);
  assert.equal(bulk.bulkRangeDays('2028-01-01', '2028-12-31'), 366);
  assert.equal(bulk.bulkRangeDays('2027-02-01', '2027-01-01'), null);
  assert.match(bulk.bulkRangeError('2027-02-01', '2027-01-01'), /önce/);
  assert.match(bulk.bulkRangeError('2027-01-01', '2028-06-01'), /366/);
  assert.equal(bulk.bulkRangeError('2027-01-01', '2027-01-10'), null);
});

test('bulk closing plan: one request per room type, only stopSell, versions kept, never more than 400 items (4.7)', () => {
  const rows = {
    a: [
      { stayDate: '2027-01-01', stopSell: false, version: 3 },
      { stayDate: '2027-01-02', stopSell: true, version: 1 },
      // 2027-01-03 has no row: nothing to close, it is skipped
    ],
    b: [{ stayDate: '2027-01-01', stopSell: false, version: 7 }],
  };
  const plan = bulk.planBulkStopSell({ from: '2027-01-01', to: '2027-01-03', roomTypeIds: ['a', 'b'], close: true, rows });
  assert.equal(plan.roomTypes, 2);
  assert.equal(plan.days, 3);
  assert.equal(plan.skipped, 3); // a: 01-03, b: 01-02 and 01-03
  assert.deepEqual(plan.requests, [
    { roomTypeId: 'a', items: [{ roomTypeId: 'a', stayDate: '2027-01-01', stopSell: true, expectedVersion: 3 }] },
    { roomTypeId: 'b', items: [{ roomTypeId: 'b', stayDate: '2027-01-01', stopSell: true, expectedVersion: 7 }] },
  ]);
  for (const item of plan.requests.flatMap(r => r.items)) {
    assert.deepEqual(Object.keys(item).sort(), ['expectedVersion', 'roomTypeId', 'stayDate', 'stopSell']); // no allotment sent
  }
  const open = bulk.planBulkStopSell({ from: '2027-01-01', to: '2027-01-02', roomTypeIds: ['a'], close: false, rows });
  assert.deepEqual(open.requests[0].items.map(i => i.stayDate), ['2027-01-02']);
  assert.equal(open.requests[0].items[0].stopSell, false);

  const full = Array.from({ length: 366 }, (_, i) => ({ stayDate: new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10), stopSell: false, version: 0 }));
  const big = bulk.planBulkStopSell({ from: '2028-01-01', to: '2028-12-31', roomTypeIds: ['x'], close: true, rows: { x: full } });
  assert.equal(big.requests[0].items.length, 366);
  assert.ok(big.requests[0].items.length <= bulk.MAX_ITEMS_PER_REQUEST);
});

test('bulk closing plan: invalid input gives no plan; the preview sentence is exact (4.7)', () => {
  assert.equal(bulk.planBulkStopSell({ from: '', to: '2027-01-02', roomTypeIds: ['a'], close: true, rows: {} }), null);
  assert.equal(bulk.planBulkStopSell({ from: '2027-01-01', to: '2027-01-02', roomTypeIds: [], close: true, rows: {} }), null);
  assert.equal(bulk.bulkPreviewText({ roomTypes: 3, days: 90 }, true), '3 oda tipi, 90 gün kapatılacak. Mevcut rezervasyonlar etkilenmez.');
  assert.equal(bulk.bulkPreviewText({ roomTypes: 1, days: 2 }, false), '1 oda tipi, 2 gün açılacak. Mevcut rezervasyonlar etkilenmez.');
  assert.equal(bulk.missingDaysText(5), '5 gün henüz takvimde yok. Takvime eklendiklerinde satışa açık gelirler, o günleri ayrıca kapatmanız gerekir.');
});

test('12.18 the result counts days of the range per room type, the header is a Turkish range', () => {
  assert.equal(bulk.bulkDoneText({ roomTypes: 3, days: 90 }, true), '3 oda tipinde 90 gün kapatıldı.');
  assert.equal(bulk.bulkDoneText({ roomTypes: 1, days: 2 }, false), '1 oda tipinde 2 gün açıldı.');
  assert.equal(bulk.dateRangeTitle('2026-12-31', '2027-01-06'), '31.12.2026 - 06.01.2027');
});
