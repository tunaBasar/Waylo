import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Every link a guest sees in the header, footer, bottom bar and home must open without an account,
// unless it is an account page on purpose (it then sends the guest to the login and back).
const source = await readFile(new URL('../src/lib/surface.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const FILES = [
  'app/(customer)/layout.tsx', 'app/(customer)/page.tsx',
  'components/shell/CustomerHeader.tsx', 'components/shell/CustomerBottomBar.tsx', 'components/shell/AccountLinks.tsx',
  'components/home/HomeHero.tsx', 'components/home/NextTripCard.tsx', 'components/home/PopularCities.tsx',
  'components/packages/PackagesShelf.tsx', 'components/packages/PackageCard.tsx',
];
/** Account pages on purpose: a guest who opens them is asked to log in. */
const ACCOUNT = ['/orders', '/cart', '/favourites', '/profile', '/rentals', '/friends', '/split-invitations', '/price-alerts', '/support', '/settings', '/partner'];

function links(text) {
  const out = new Set();
  for (const r of text.matchAll(/href(?::\s*|=\{?\s*)["'`](\/[^"'`$#?]*)/g)) out.add(r[1].replace(/\/+$/, '') || '/');
  return [...out];
}

test('every guest-visible link is public or an intended account page', async () => {
  const seen = [];
  for (const f of FILES) {
    const text = await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
    for (const p of links(text)) {
      seen.push(p);
      const account = ACCOUNT.some((a) => p === a || p.startsWith(`${a}/`));
      assert.ok(m.isPublicBrowsePath(p) || account, `${f}: ${p} is neither public nor an account page`);
    }
  }
  for (const p of ['/kurumsal', '/paketler', '/yardim', '/isletme']) assert.ok(seen.includes(p), `expected link ${p}`);
});

test('group and package pages are public, own group requests are not', () => {
  for (const p of ['/kurumsal', '/paketler', '/paketler/abc', '/turlar', '/turlar/abc']) assert.equal(m.isPublicBrowsePath(p), true, p);
  for (const p of ['/kurumsal/talepler', '/kurumsal/talepler/abc']) assert.equal(m.isPublicBrowsePath(p), false, p);
});
