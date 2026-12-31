import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}

const r = await load('../src/lib/tour-review.ts');
const ORG = 'org-1';
const tour = {
  id: 't1', organizationId: ORG, agencyName: 'Ege Tur', status: 'PENDING_REVIEW', title: 'Kapadokya', summary: 's',
  description: null, departureCity: 'Ankara', places: [], days: 3, nights: 2, plan: [], included: ['Otel'], excluded: ['Öğle yemeği'],
  meetingPoint: 'Kızılay', languages: null, minAge: null, maxAge: null, accessibilityNote: null, freeCancelDays: 35,
  priceAdult: 6900, priceChild: 4500, childMaxAge: 11, singleSupplement: 1200, currency: 'TRY', photos: [],
  departures: [
    { id: 'd2', date: '2027-03-10', time: '08:00:00', capacity: 30, free: 30, sold: 0, priceAdult: 7200, priceChild: null, minPeople: 12, state: 'OPEN', cancelReason: null },
    { id: 'd1', date: '2027-02-01', time: '07:30:00', capacity: 20, free: 18, sold: 2, priceAdult: null, priceChild: null, minPeople: null, state: 'OPEN', cancelReason: null },
  ],
  submittedAt: null, publishedAt: null, updatedAt: '2027-01-01T00:00:00Z', rejectionReason: null,
};

test('sale facts: child price with its age, single room, meeting point; a cancel day above 30 falls back to 30 like the server', () => {
  const f = Object.fromEntries(r.tourSaleFacts(tour).map(x => [x.label, x]));
  assert.equal(f['Yetişkin fiyatı'].value, '6.900 TL');
  assert.equal(f['Çocuk fiyatı'].value, '4.500 TL, 11 yaşına kadar');
  assert.equal(f['Tek kişilik oda farkı'].value, '1.200 TL');
  assert.equal(f['Buluşma noktası'].value, 'Kızılay');
  assert.equal(f['Rehberlik dilleri'].value, 'Girilmemiş');
  assert.equal(f['Rehberlik dilleri'].missing, true);
  assert.match(f['İptal koşulu'].value, /30 gün öncesine/);
  const empty = Object.fromEntries(r.tourSaleFacts({ ...tour, freeCancelDays: null, meetingPoint: '  ' }).map(x => [x.label, x]));
  assert.equal(empty['Buluşma noktası'].missing, true);
  assert.match(empty['İptal koşulu'].value, /^Girilmemiş, yasal/);
});

test('departures sorted by date, own price over the tour price, minimum and last free cancel day', () => {
  const rows = r.departureReviewRows({ ...tour, freeCancelDays: 10 });
  assert.deepEqual(rows.map(x => x.id), ['d1', 'd2']);
  assert.equal(rows[0].when, '01.02.2027 07:30');
  assert.equal(rows[0].adult, '6.900 TL');
  assert.equal(rows[1].adult, '7.200 TL');
  assert.equal(rows[1].child, '4.500 TL (11 yaşına kadar)');
  assert.equal(rows[0].capacity, '20 kişi, 2 satıldı');
  assert.match(rows[0].minimum, /^Yok/);
  assert.match(rows[1].minimum, /^En az 12 kişi\. .*karar günü yok/);
  assert.equal(rows[0].freeCancelUntil, '22.01.2027');
  assert.equal(r.minusDays('2027-03-01', 1), '2027-02-28');
});

test('agency: TÜRSAB number only from an approved, unexpired certificate of this organization', () => {
  const doc = (o) => ({ id: 'x', organizationId: ORG, type: 'TURSAB_CERTIFICATE', documentNumber: '1234', validUntil: null,
    status: 'APPROVED', rejectReason: null, fileName: 'a.pdf', createdAt: '2027-01-01T00:00:00Z', ...o });
  const today = '2027-01-01';
  assert.equal(r.agencyReviewFacts([doc({})], ORG, today).tursab.value, '1234');
  assert.equal(r.agencyReviewFacts([doc({ organizationId: 'other' })], ORG, today).tursab.missing, true);
  const expired = r.agencyReviewFacts([doc({ validUntil: '2026-12-31' })], ORG, today);
  assert.equal(expired.tursab.missing, true);
  assert.match(expired.documents[0].value, /Süresi doldu \(31\.12\.2026\)/);
  const rejected = r.agencyReviewFacts([doc({ type: 'TAX_CERTIFICATE', status: 'REJECTED', rejectReason: 'Okunmuyor' })], ORG, today);
  assert.equal(rejected.documents[0].value, '1234: Reddedildi, gerekçe: Okunmuyor');
  assert.equal(r.agencyReviewFacts([], ORG, today).documents[0].value, 'Acente henüz belge yüklemedi');
});

test('the admin tour review renders the facts and loads every agency document', async () => {
  const src = await readFile(new URL('../src/app/admin/tours/page.tsx', import.meta.url), 'utf8');
  assert.match(src, /<TourReviewFacts tour=\{open\}/);
  assert.match(src, /adminTourApi\.documents\(\)\.then/);
});
