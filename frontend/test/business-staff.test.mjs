import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/business-staff.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const staff = { roles: [{ role: 'ORGANIZATION_STAFF', scopeType: 'ORGANIZATION' }] };
const owner = { roles: [{ role: 'ORGANIZATION_OWNER', scopeType: 'ORGANIZATION' }] };
const busNav = ['/partner/bus/buses', '/partner/bus/trips', '/partner/bus/boarding', '/partner/bus/settings', '/partner/orders', '/partner/redeem',
  '/partner/earnings', '/partner/support'].map(href => ({ href }));
const carNav = ['/partner/car/branches', '/partner/car/vehicles', '/partner/car/rates', '/partner/car/documents', '/partner/car/rentals',
  '/partner/orders', '/partner/packages', '/partner/redeem', '/partner/earnings', '/partner/support'].map(href => ({ href }));

test('a staff member sees only pages his role may open, the owner gets Ekip before Destek', () => {
  assert.deepEqual(m.businessStaffNav(staff, carNav, m.TEAM_NAV_ITEM).map(i => i.href),
    ['/partner/car/rentals', '/partner/orders', '/partner/redeem', '/partner/support']);
  const own = m.businessStaffNav(owner, carNav, m.TEAM_NAV_ITEM).map(i => i.href);
  assert.equal(own.indexOf('/partner/team'), own.indexOf('/partner/support') - 1);
  assert.equal(m.businessStaffNav(null, carNav, m.TEAM_NAV_ITEM).length, carNav.length);
  assert.equal(m.isOrgStaff({ roles: [...staff.roles, ...owner.roles] }), false);
  assert.deepEqual(m.businessStaffNav(staff, busNav, m.TEAM_NAV_ITEM).map(i => i.href),
    ['/partner/bus/boarding', '/partner/orders', '/partner/redeem', '/partner/support']);
});

test('start page lists today\'s work', () => {
  // s2-3: the lists come from the open tabs (to pick up / on rent, return pending); a returned rental is in neither
  const r = m.openTodaysRentals(
    [{ id: 'a', pickupAt: '2027-01-01T10:00:00', returnAt: '2027-01-03T10:00:00' },
      { id: 'f', pickupAt: '2027-01-04T10:00:00', returnAt: '2027-01-05T10:00:00' }],
    [{ id: 'b', pickupAt: '2026-12-29T10:00:00', returnAt: '2027-01-01T09:00:00' },
      { id: 'o', pickupAt: '2027-01-01T07:45:00', returnAt: '2027-01-05T10:30:00' }],
    '2027-01-01');
  assert.deepEqual([r.pickups.map(x => x.id), r.returns.map(x => x.id)], [['a'], ['b']]);
  assert.deepEqual(m.todaysTrips([{ id: 't', status: 'PUBLISHED', stops: [{ departureAt: '2027-01-01T08:00:00' }] },
    { id: 'x', status: 'CANCELLED', stops: [{ departureAt: '2027-01-01T09:00:00' }] }], '2027-01-01').map(t => t.id), ['t']);
  const d = m.nextDepartures([{ id: 'T', title: 'Efes', departures: [
    { id: 'd2', date: '2027-01-05', time: '08:00', state: 'OPEN' }, { id: 'd1', date: '2027-01-02', time: '08:00', state: 'OPEN' },
    { id: 'd0', date: '2026-12-30', time: '08:00', state: 'OPEN' }, { id: 'dx', date: '2027-01-03', time: '08:00', state: 'CANCELLED' }] }], '2027-01-01');
  assert.deepEqual(d.map(x => x.departure.id), ['d1', 'd2']);
});

test('team page invites Çalışan without a hotel for car, bus and agency and says what the role may do', async () => {
  const page = await readFile(new URL('../src/app/partner/team/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /const staffOnly = isCarRentalOrg \|\| isBusOrg \|\| isTourOrg;/);
  assert.match(page, /\{ email: email\.trim\(\), role: 'ORGANIZATION_STAFF' \}/);
  assert.match(page, /STAFF_ROLE_TEXT\[businessType as StaffBusiness\]/);
  for (const t of Object.values(m.STAFF_ROLE_TEXT)) assert.match(t, /kazançları, banka hesabını ve ekibi göremez/);
});

test('bus staff start page leads to boarding, the passenger list one tap away', async () => {
  const home = await readFile(new URL('../src/components/partner/StaffHome.tsx', import.meta.url), 'utf8');
  assert.match(home, /\/partner\/bus\/boarding\?trip=/);
  assert.match(home, /\/partner\/bus\/manifest\?trip=/);
});
