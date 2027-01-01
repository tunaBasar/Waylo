import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// s4 01.01.2027: one page guard for every partner page, the menu of the role decides.
const load = async (file) => {
  const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const g = await load('partner-page-guard.ts');
const bs = await load('business-staff.ts');
const shell = await readFile(new URL('../src/app/partner/PartnerShell.tsx', import.meta.url), 'utf8');
const pages = (await readFile(new URL('../src/app/partner/tour/nav.ts', import.meta.url), 'utf8'));

const staff = { roles: [{ role: 'ORGANIZATION_STAFF', scopeType: 'ORGANIZATION' }] };
const owner = { roles: [{ role: 'ORGANIZATION_OWNER', scopeType: 'ORGANIZATION' }] };
const hrefs = (...h) => h.map(href => ({ href }));
const tourNav = hrefs('/partner/tour', '/partner/tour/documents', '/partner/orders', '/partner/redeem', '/partner/earnings', '/partner/support');
const carNav = hrefs('/partner/car/branches', '/partner/car/vehicles', '/partner/car/rates', '/partner/car/one-way', '/partner/car/documents',
  '/partner/car/rentals', '/partner/orders', '/partner/packages', '/partner/redeem', '/partner/earnings', '/partner/support');
const busNav = hrefs('/partner/bus/buses', '/partner/bus/trips', '/partner/bus/documents', '/partner/bus/bookings', '/partner/bus/boarding',
  '/partner/bus/settings', '/partner/orders', '/partner/packages', '/partner/redeem', '/partner/earnings', '/partner/support');
// hotelNavFor + financeNavFor + packagesNavFor of a HOTEL_STAFF (reception)
const receptionNav = hrefs('/partner/arrivals', '/partner/orders', '/partner/redeem', '/partner/support', '/yardim#isletmeler', '/partner/reviews', '/partner');

const ALL = ['/partner/amenities', '/partner/arrivals', '/partner/automation', '/partner/bulk-prices', '/partner/bus/boarding',
  '/partner/bus/bookings', '/partner/bus/buses', '/partner/bus/documents', '/partner/bus/manifest', '/partner/bus/seat-plan',
  '/partner/bus/settings', '/partner/bus/trips', '/partner/calendar', '/partner/car/branches', '/partner/car/documents',
  '/partner/car/one-way', '/partner/car/rates', '/partner/car/rentals/abc/return', '/partner/car/rentals', '/partner/car/vehicles',
  '/partner/channel', '/partner/documents', '/partner/earnings', '/partner/orders', '/partner/packages/abc', '/partner/packages/new',
  '/partner/packages', '/partner', '/partner/rate-plans', '/partner/redeem', '/partner/reports', '/partner/reviews', '/partner/room-types',
  '/partner/support', '/partner/team', '/partner/tour/documents', '/partner/tour/t1/departures/d1', '/partner/tour/t1', '/partner/tour/new',
  '/partner/tour'];
const open = (nav, opts) => ALL.filter(p => g.pageAllowed(p, nav, opts)).sort();

test('tour staff: /partner/tour, /partner/tour/new and the editor say Erişim yok, the participant list opens', () => {
  const nav = bs.businessStaffNav(staff, tourNav, bs.TEAM_NAV_ITEM);
  assert.deepEqual(open(nav, { tourDesk: true }),
    ['/partner', '/partner/orders', '/partner/redeem', '/partner/support', '/partner/tour/t1/departures/d1'].sort());
});

test('car staff: rentals with the return page, nothing of fleet, prices or money', () => {
  const nav = bs.businessStaffNav(staff, carNav, bs.TEAM_NAV_ITEM);
  assert.deepEqual(open(nav), ['/partner', '/partner/car/rentals', '/partner/car/rentals/abc/return', '/partner/orders', '/partner/redeem', '/partner/support'].sort());
});

test('bus staff: boarding and the manifest, no trips, buses, seat plan or settings', () => {
  const nav = bs.businessStaffNav(staff, busNav, bs.TEAM_NAV_ITEM);
  assert.deepEqual(open(nav), ['/partner', '/partner/bus/boarding', '/partner/bus/manifest', '/partner/orders', '/partner/redeem', '/partner/support'].sort());
});

test('hotel reception: arrivals, orders, QR, support, reviews', () => {
  assert.deepEqual(open(receptionNav), ['/partner', '/partner/arrivals', '/partner/orders', '/partner/redeem', '/partner/reviews', '/partner/support'].sort());
});

test('owners keep their pages, detail pages open from their menu entry', () => {
  const tour = bs.businessStaffNav(owner, tourNav, bs.TEAM_NAV_ITEM);
  for (const p of ['/partner/tour', '/partner/tour/new', '/partner/tour/t1', '/partner/tour/t1/departures/d1', '/partner/earnings', '/partner/team']) {
    assert.ok(g.pageAllowed(p, tour, { tourDesk: true }), p);
  }
  const bus = bs.businessStaffNav(owner, busNav, bs.TEAM_NAV_ITEM);
  for (const p of ['/partner/bus/manifest', '/partner/bus/seat-plan', '/partner/bus/trips/', '/partner/team']) assert.ok(g.pageAllowed(p, bus), p);
});

test('no decision while loading, the start page always opens', () => {
  assert.equal(g.pageAllowed('/partner/tour/new', null), true);
  assert.equal(g.pageAllowed('/partner', []), true);
  assert.equal(g.pageAllowed('/partner/tour/new', []), false);
});

test('the shell guards every page with the menu it shows, in one place', () => {
  assert.match(shell, /pageAllowed\(pathname \?\? '', nav, \{ tourDesk: isTourOrg \}\)/);
  assert.match(shell, /title=\{PAGE_FORBIDDEN_TITLE\}/);
  assert.equal(g.PAGE_FORBIDDEN_TITLE, 'Erişim yok');
  assert.ok(pages.includes("'/partner/tour'"));
});
