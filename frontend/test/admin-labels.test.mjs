import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');
const l = await load('../src/lib/admin-labels.ts');

test('codes the operations persona saw raw have Turkish words; an unknown code stays visible', () => {
  assert.equal(l.labelOf(l.ORDER_VERTICAL_LABEL, 'TOUR'), 'Tur');
  assert.equal(l.labelOf(l.BUSINESS_TYPE_TEXT, 'TRAVEL_AGENCY'), 'Seyahat acentesi');
  assert.equal(`${l.labelOf(l.PUBLICATION_DECISION_LABEL, 'SUBMIT')} (${l.labelOf(l.ACTOR_LABEL, 'PARTNER')})`, 'İncelemeye gönderildi (İşletme)');
  assert.equal(l.labelOf(l.PUBLICATION_DECISION_LABEL, 'NEW_THING'), 'NEW_THING');
  assert.equal(l.labelOf(l.ACTOR_LABEL, null), '');
});

test('every OrderItemVertical and HotelPublicationDecision value of the services has a word', async () => {
  const vert = await readFile(new URL('../../package-booking-service/src/main/java/com/waylo/packagebookingservice/domain/OrderItemVertical.java', import.meta.url), 'utf8');
  for (const v of vert.match(/^\s+([A-Z]+),?\s*$/gm).map(s => s.trim().replace(',', ''))) assert.ok(l.ORDER_VERTICAL_LABEL[v], v);
  const dec = await readFile(new URL('../../hotel-service/src/main/java/com/waylo/hotelservice/publication/HotelPublicationDecision.java', import.meta.url), 'utf8');
  for (const v of dec.match(/enum Type \{([^}]*)\}/)[1].split(',').map(s => s.trim())) assert.ok(l.PUBLICATION_DECISION_LABEL[v], v);
  for (const v of dec.match(/enum ActorRole \{([^}]*)\}/)[1].split(',').map(s => s.trim())) assert.ok(l.ACTOR_LABEL[v], v);
});

test('the pages use the words: order filter with Tur, company type, decision history, agency document company, tax rate author', async () => {
  assert.match(await read('app/admin/bookings/page.tsx'), /const verticalLabel = ORDER_VERTICAL_LABEL;/);
  assert.match(await read('app/admin/organizations/page.tsx'), /const BUSINESS_LABEL = BUSINESS_TYPE_TEXT;/);
  assert.match(await read('app/admin/hotel-publications/page.tsx'), /labelOf\(PUBLICATION_DECISION_LABEL, x\.decision\)[^]*labelOf\(ACTOR_LABEL, x\.actorRole\)/);
  const tours = await read('app/admin/tours/page.tsx');
  assert.match(tours, /cell: d => orgLabel\(orgNames, d\.organizationId\)/);
  assert.doesNotMatch(tours, /organizationId\.slice\(0, 8\)/);
  assert.match(await read('app/admin/payments/page.tsx'), /TOUR: 'Turlar'/);
  assert.doesNotMatch(await read('app/admin/tax-rates/page.tsx'), /createdBy\.slice/);
});
