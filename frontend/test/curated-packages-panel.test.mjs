import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(rel) {
  const source = await readFile(new URL(rel, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const form = () => load('../src/components/packages/panel/package-form.ts');
const perms = () => load('../src/lib/partner-permissions.ts');

const managed = {
  id: 'p1', ownerType: 'PARTNER', creatorName: 'Deniz Otel', title: 'Bodrum kaçamağı', summary: 'Üç gece deniz kenarında',
  description: null, city: 'Bodrum', nights: 3, startFrom: '2027-05-01', startTo: null,
  hotel: { id: 'h1', name: 'Deniz Otel', stars: 4, coverMediaId: null, coverCredit: null, roomTypeId: 'r1', roomTypeName: 'Deniz manzaralı' },
  transport: { mode: 'FLIGHT', originCity: 'İstanbul' }, car: { branchId: 'b1', branchName: 'Bodrum Merkez', category: 'SUV' },
  publishedAt: null, status: 'DRAFT', rejectionReason: null, organizationId: 'o1', createdAt: 'x', updatedAt: 'x', submittedAt: null, orderCount: 0,
};

test('formFrom then requestFrom keeps every field and turns empty strings into null', async () => {
  const { formFrom, requestFrom } = await form();
  assert.deepEqual(requestFrom(formFrom(managed)), {
    title: 'Bodrum kaçamağı', summary: 'Üç gece deniz kenarında', description: null, nights: 3,
    startFrom: '2027-05-01', startTo: null, hotelId: 'h1', roomTypeId: 'r1', roomTypeName: 'Deniz manzaralı',
    transportMode: 'FLIGHT', originCity: 'İstanbul', carBranchId: 'b1', carBranchName: 'Bodrum Merkez', carCategory: 'SUV',
  });
});

test('requestFrom drops the origin without transport and the car fields without a branch', async () => {
  const { EMPTY_PACKAGE_FORM, requestFrom } = await form();
  const r = requestFrom({ ...EMPTY_PACKAGE_FORM, hotelId: 'h1', transportMode: 'NONE', originCity: 'Ankara', carCategory: 'SUV', roomTypeName: 'x' });
  assert.equal(r.originCity, null);
  assert.equal(r.carBranchId, null);
  assert.equal(r.carCategory, null);
  assert.equal(r.roomTypeId, null);
  assert.equal(r.roomTypeName, null);
});

test('previewFrom matches the includedLines input shape', async () => {
  const { formFrom, previewFrom } = await form();
  const p = previewFrom(formFrom(managed));
  assert.deepEqual(p.transport, { mode: 'FLIGHT', originCity: 'İstanbul' });
  assert.equal(p.hotel.roomTypeName, 'Deniz manzaralı');
  assert.equal(p.car.category, 'SUV');
});

test('own hotels come first, each once', async () => {
  const { hotelsOwnFirst } = await form();
  const out = hotelsOwnFirst([{ id: 'a' }, { id: 'b' }], [{ id: 'c' }, { id: 'a' }]);
  assert.deepEqual(out.map(h => h.id), ['a', 'b', 'c']);
});

test('uniqueCities folds case, skips blanks and keeps order', async () => {
  const { uniqueCities } = await form();
  assert.deepEqual(uniqueCities(['İzmir', 'izmir', '', null, ' Ankara ', 'İZMİR']), ['İzmir', 'Ankara']);
  assert.equal(uniqueCities(['a', 'b', 'c'], 2).length, 2);
});

test('admin tabs start with İncelemede and the reason is 5..500 chars', async () => {
  const { ADMIN_STATUS_TABS, reasonValid } = await form();
  assert.equal(ADMIN_STATUS_TABS[0], 'PENDING_REVIEW');
  assert.equal(reasonValid('kısa'), false);
  assert.equal(reasonValid('  yeterli  '), true);
  assert.equal(reasonValid('x'.repeat(501)), false);
});

test('cardFrom builds the customer card from the form, cover snapshot and creator included', async () => {
  const { cardFrom, formFrom, EMPTY_PACKAGE_FORM } = await form();
  const withCover = { ...managed, hotel: { ...managed.hotel, coverMediaId: 'm1', coverCredit: 'Foto: Otel' } };
  const c = cardFrom(formFrom(withCover), { ownerType: 'PARTNER', creatorName: 'Deniz Otel' }, 'p1');
  assert.equal(c.id, 'p1');
  assert.equal(c.title, 'Bodrum kaçamağı');
  assert.equal(c.city, 'Bodrum');
  assert.equal(c.nights, 3);
  assert.equal(c.creatorName, 'Deniz Otel');
  assert.equal(c.publishedAt, null);
  assert.deepEqual(c.hotel, { id: 'h1', name: 'Deniz Otel', stars: 4, coverMediaId: 'm1', coverCredit: 'Foto: Otel', roomTypeId: 'r1', roomTypeName: 'Deniz manzaralı' });
  assert.deepEqual(c.transport, { mode: 'FLIGHT', originCity: 'İstanbul' });
  assert.deepEqual(c.car, { branchId: 'b1', branchName: 'Bodrum Merkez', category: 'SUV' });
  const empty = cardFrom(EMPTY_PACKAGE_FORM, { ownerType: 'WAYLO', creatorName: 'Waylo' });
  assert.equal(empty.id, 'preview');
  assert.equal(empty.title, 'Başlık');
  assert.equal(empty.hotel.coverMediaId, null);
  assert.equal(empty.car, null);
});

test('PACKAGE_MANAGE roles: owners and managers, not hotel staff', async () => {
  const { canManagePackages, packagesNavFor } = await perms();
  const m = role => ({ roles: [{ role, scopeType: 'HOTEL', scopeId: 'h1' }] });
  assert.equal(canManagePackages(m('ORGANIZATION_OWNER')), true);
  assert.equal(canManagePackages(m('HOTEL_OWNER')), true);
  assert.equal(canManagePackages(m('HOTEL_MANAGER')), true);
  assert.equal(canManagePackages(m('HOTEL_STAFF')), false);
  assert.equal(canManagePackages(null), false);
  const nav = [{ href: '/partner/orders' }, { href: '/partner/packages' }];
  assert.deepEqual(packagesNavFor(m('HOTEL_STAFF'), nav).map(n => n.href), ['/partner/orders']);
  assert.equal(packagesNavFor(null, nav).length, 2);
});
