import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function mod() {
  const source = await readFile(new URL('../src/lib/panel-nav.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const labels = groups => groups.map(g => [g.label, g.items.map(i => i.href)]);

test('panel nav: ungrouped product links first, then groups in the given order', async () => {
  const { groupNav } = await mod();
  const items = [
    { href: '/partner', group: 'Hesap' },
    { href: '/partner/room-types' },
    { href: '/partner/orders', group: 'Satış' },
    { href: '/partner/earnings', group: 'Finans' },
    { href: '/partner/calendar' },
    { href: '/partner/redeem', group: 'Satış' },
  ];
  assert.deepEqual(labels(groupNav(items, ['Satış', 'Finans', 'Hesap'])), [
    [null, ['/partner/room-types', '/partner/calendar']],
    ['Satış', ['/partner/orders', '/partner/redeem']],
    ['Finans', ['/partner/earnings']],
    ['Hesap', ['/partner']],
  ]);
});

test('panel nav: a group with no visible link is not shown', async () => {
  const { groupNav } = await mod();
  // financeNavFor removed /partner/earnings: the Finans group disappears
  const items = [{ href: '/partner/orders', group: 'Satış' }, { href: '/partner/team', group: 'Ekip ve destek' }];
  assert.deepEqual(labels(groupNav(items, ['Satış', 'Finans', 'Ekip ve destek'])), [
    ['Satış', ['/partner/orders']],
    ['Ekip ve destek', ['/partner/team']],
  ]);
});

test('panel nav: no leading group when every link has a group; unknown groups keep appearance order', async () => {
  const { groupNav } = await mod();
  const items = [{ href: '/a', group: 'B' }, { href: '/b', group: 'A' }, { href: '/c', group: 'Genel' }];
  assert.deepEqual(labels(groupNav(items, ['Genel'])), [
    ['Genel', ['/c']],
    ['B', ['/a']],
    ['A', ['/b']],
  ]);
  assert.deepEqual(groupNav([]), []);
});

test('panel nav: active rule matches exact items only on their own path', async () => {
  const { isNavActive } = await mod();
  assert.equal(isNavActive('/admin', { href: '/admin', exact: true }), true);
  assert.equal(isNavActive('/admin/users', { href: '/admin', exact: true }), false);
  assert.equal(isNavActive('/admin/users/5', { href: '/admin/users' }), true);
  assert.equal(isNavActive('/admin/users-x', { href: '/admin/users' }), false);
});
