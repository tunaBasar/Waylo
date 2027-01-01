import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

let seq = 0;
async function load(file, strip = s => s) {
  const source = strip(await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8'));
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${seq++}`);
}

const perms = await load('partner-permissions.ts');
const ms = (...roles) => ({ roles: roles.map(([role, scopeType, scopeId]) => ({ role, scopeType, scopeId })) });
const owner = ms(['ORGANIZATION_OWNER', 'ORGANIZATION', 'o']);
const otherHotelOwner = ms(['HOTEL_OWNER', 'HOTEL', 'h2']);
const manager = ms(['HOTEL_MANAGER', 'HOTEL', 'h1']);
const staff = ms(['HOTEL_STAFF', 'HOTEL', 'h1']);
const nav = ['/partner', '/partner/room-types', '/partner/rate-plans', '/partner/calendar', '/partner/orders', '/partner/team', '/partner/redeem'].map(href => ({ href }));
const hrefs = list => list.map(i => i.href);

test('canManageHotel', () => {
  assert.equal(perms.canManageHotel(owner, 'h1'), true);
  assert.equal(perms.canManageHotel(otherHotelOwner, 'h1'), false);
  assert.equal(perms.canManageHotel(manager, 'h1'), true);
  assert.equal(perms.canManageHotel(staff, 'h1'), false);
  assert.equal(perms.canManageHotel(null, 'h1'), false);
});

test('canViewTeam', () => {
  assert.equal(perms.canViewTeam(owner), true);
  assert.equal(perms.canViewTeam(otherHotelOwner), true);
  assert.equal(perms.canViewTeam(manager), true);
  assert.equal(perms.canViewTeam(staff), false);
  assert.equal(perms.canViewTeam(null), false);
});

test('canViewFinance: owner, hotel owner and manager only', () => {
  assert.equal(perms.canViewFinance(owner), true);
  assert.equal(perms.canViewFinance(otherHotelOwner), true);
  assert.equal(perms.canViewFinance(manager), true);
  assert.equal(perms.canViewFinance(staff), false);
  assert.equal(perms.canViewFinance(null), false);
});

test('financeNavFor: Kazançlar only for the organization owner (D148: hotel roles get 403 HOTEL_SCOPED there)', () => {
  const full = ['/partner', '/partner/orders', '/partner/earnings', '/partner/redeem'].map(href => ({ href }));
  assert.equal(perms.financeNavFor(owner, full).length, full.length);
  assert.deepEqual(hrefs(perms.financeNavFor(manager, full)), ['/partner', '/partner/orders', '/partner/redeem']);
  assert.deepEqual(hrefs(perms.financeNavFor(otherHotelOwner, full)), ['/partner', '/partner/orders', '/partner/redeem']);
  assert.equal(perms.canViewCompanyMoney(owner), true);
  assert.equal(perms.canViewCompanyMoney(manager), false);
  assert.equal(perms.canViewCompanyMoney(otherHotelOwner), false);
  assert.match(perms.COMPANY_MONEY_FORBIDDEN_TEXT, /yalnız işletmenin sahibi/);
  assert.deepEqual(hrefs(perms.financeNavFor(staff, full)), ['/partner', '/partner/orders', '/partner/redeem']);
  assert.equal(perms.financeNavFor(null, full), full);
});

test('finance 403 text', () => {
  assert.equal(perms.FINANCE_FORBIDDEN_TEXT, 'Bu sayfayı yalnızca işletme sahibi ve yöneticisi görebilir.');
});

test('hotelNavFor', () => {
  assert.equal(perms.hotelNavFor(owner, 'h1', nav).length, nav.length);
  assert.equal(perms.hotelNavFor(manager, 'h1', nav).length, nav.length);
  assert.deepEqual(hrefs(perms.hotelNavFor(staff, 'h1', nav)), ['/partner', '/partner/orders', '/partner/redeem']);
  // owner of another hotel: no room management here, but may view the team
  assert.deepEqual(hrefs(perms.hotelNavFor(otherHotelOwner, 'h1', nav)), ['/partner', '/partner/orders', '/partner/team', '/partner/redeem']);
  assert.equal(perms.hotelNavFor(null, 'h1', nav), nav);
});

test('sectionErrorMessage maps 403 to Turkish text with the role', async () => {
  const m = await load('partner.ts', s => s.replace(/import \{[^}]+\} from '\.\/api';\n?/, 'class ApiError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }\nglobalThis.__ApiError = ApiError;\n'));
  const E = globalThis.__ApiError;
  const forbidden = new E('Not allowed to perform this action', 403, null);
  assert.equal(m.sectionErrorMessage(forbidden, staff.roles, 'x'),
    'Bu bölüm için yetkiniz yok (rolünüz: Otel personeli). İşletme sahibinden yetki isteyin.');
  assert.equal(m.sectionErrorMessage(forbidden, undefined, 'x'), 'Bu bölüm için yetkiniz yok. İşletme sahibinden yetki isteyin.');
  assert.equal(m.partnerErrorMessage(forbidden, 'x'), 'Bu işlem için yetkiniz yok.');
  assert.equal(m.sectionErrorMessage(new E('Boom', 500, null), staff.roles, 'x'), 'Boom');
  assert.equal(m.sectionErrorMessage('weird', staff.roles, 'fallback'), 'fallback');
});

test('team scope (4.6): hotel lists, grant and revoke follow the server rules', () => {
  const hotels = [{ id: 'h1' }, { id: 'h2' }];
  assert.deepEqual(perms.hotelsForMembership(owner, hotels).map(h => h.id), ['h1', 'h2']);
  assert.deepEqual(perms.hotelsForMembership(manager, hotels).map(h => h.id), ['h1']);
  const hotelOwner1 = ms(['HOTEL_OWNER', 'HOTEL', 'h1']);
  assert.deepEqual(perms.hotelsForGrant(hotelOwner1, hotels).map(h => h.id), ['h1']);
  assert.deepEqual(perms.hotelsForGrant(manager, hotels), []);
  assert.deepEqual(perms.hotelsForGrant(owner, hotels).map(h => h.id), ['h1', 'h2']);
  assert.deepEqual(perms.grantableRolesFor(owner, 'h1'), ['HOTEL_MANAGER', 'HOTEL_STAFF', 'HOTEL_OWNER']);
  assert.deepEqual(perms.grantableRolesFor(hotelOwner1, 'h1'), ['HOTEL_MANAGER', 'HOTEL_STAFF']);
  assert.deepEqual(perms.grantableRolesFor(hotelOwner1, 'h2'), []);
  assert.deepEqual(perms.grantableRolesFor(manager, 'h1'), []);
  const g = (role, scopeId = 'h1') => ({ role, scopeType: 'HOTEL', scopeId });
  assert.equal(perms.canRevokeGrant(owner, g('HOTEL_OWNER')), true);
  assert.equal(perms.canRevokeGrant(owner, { role: 'ORGANIZATION_OWNER', scopeType: 'ORGANIZATION', scopeId: 'o' }), false);
  assert.equal(perms.canRevokeGrant(hotelOwner1, g('HOTEL_STAFF')), true);
  assert.equal(perms.canRevokeGrant(hotelOwner1, g('HOTEL_OWNER')), false);
  assert.equal(perms.canRevokeGrant(hotelOwner1, g('HOTEL_STAFF', 'h2')), false);
  assert.equal(perms.canRevokeGrant(manager, g('HOTEL_STAFF')), false);
});
test('hotel staff and managers see no page that answers 403 (feedback s6 item 7)', () => {
  const full = ['/partner', '/partner/room-types', '/partner/amenities', '/partner/bulk-prices', '/partner/reports', '/partner/channel',
    '/partner/documents', '/partner/orders', '/partner/redeem', '/partner/team'].map(href => ({ href }));
  assert.deepEqual(hrefs(perms.hotelNavFor(staff, 'h1', full)), ['/partner', '/partner/orders', '/partner/redeem']);
  assert.deepEqual(hrefs(perms.hotelNavFor(manager, 'h1', full)),
    ['/partner', '/partner/room-types', '/partner/amenities', '/partner/bulk-prices', '/partner/reports', '/partner/orders', '/partner/redeem', '/partner/team']);
  assert.equal(perms.hotelNavFor(owner, 'h1', full).length, full.length);
});
