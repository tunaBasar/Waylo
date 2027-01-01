// WCAG 2.4.2 (PERSONA-FIXES-CONTRACT 12.8): every page segment resolves to a Turkish title.
// A page takes the title of its own segment layout, or the default of the surface layout above it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app');

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (name === 'page.tsx') out.push(dir);
  }
  return out;
}

const read = (p) => readFileSync(p, 'utf8');
const ownTitle = (dir) => {
  for (const f of ['layout.tsx', 'page.tsx']) {
    const p = join(dir, f);
    if (existsSync(p)) {
      const src = read(p);
      const m = src.match(/export const metadata[^=]*=\s*\{\s*title:\s*'([^']+)'/)
        // D131: generated titles (lib/seo-server) name their Turkish title or fallback as a literal
        ?? src.match(/pageMetadata\([^,]+,\s*'([^']+)'/) ?? src.match(/previewMetadata\([\s\S]*?,\s*'([^']+)'\)/);
      if (m) return m[1];
    }
  }
  return null;
};

// Pages that take the default of the layout in the same segment.
const DEFAULTS = new Map([
  ['', 'src/app/layout.tsx'],
  ['(customer)', 'src/app/layout.tsx'],
  ['admin', 'src/app/admin/layout.tsx'],
  ['partner', 'src/app/partner/layout.tsx'],
  ['isletme', 'src/app/isletme/layout.tsx'],
]);

test('every page segment has a Turkish title', () => {
  const dirs = pages(APP);
  assert.ok(dirs.length > 60, 'found the page segments');
  for (const dir of dirs) {
    const seg = relative(APP, dir);
    const title = ownTitle(dir);
    if (title) {
      assert.doesNotMatch(title, /\|/, `${seg}: the template adds the suffix, a title with its own "|" would carry it twice`);
      assert.doesNotMatch(title, /Travel|Package Platform/i, `${seg}: Turkish title`);
      continue;
    }
    assert.ok(DEFAULTS.has(seg), `page "${seg}" has no title (add a layout.tsx with metadata)`);
  }
});

test('root, admin, partner and isletme layouts carry the title templates', () => {
  const root = read(join(APP, 'layout.tsx'));
  assert.match(root, /default: 'Waylo: otel, uçak, otobüs ve araç tek sepette'/);
  assert.match(root, /template: '%s \| Waylo'/);
  assert.doesNotMatch(root, /Travel Package Platform/);
  for (const [dir, suffix] of [['admin', 'Waylo Yönetim'], ['partner', 'Waylo İşletme'], ['isletme', 'Waylo İşletme']]) {
    const src = read(join(APP, dir, 'layout.tsx'));
    assert.ok(src.includes(`template: '%s | ${suffix}'`), `${dir} template`);
    // absolute: the parent template ("%s | Waylo") must not wrap the full title again; a plain default would
    assert.ok(src.includes(`absolute: '`) && src.includes(`| ${suffix}', template`), `${dir} home title is absolute and full`);
    assert.doesNotMatch(src, /default:/, `${dir}: default would get "| Waylo" from the root template`);
    assert.doesNotMatch(src, /^'use client'/m, `${dir} layout is a server file so metadata works`);
  }
});

test('the surface pages that name their place use the contract examples', () => {
  assert.equal(ownTitle(join(APP, '(customer)', 'hotels')), 'Oteller');
  assert.equal(ownTitle(join(APP, '(customer)', 'cart')), 'Sepet');
  assert.equal(ownTitle(join(APP, 'partner', 'orders')), 'Siparişler');
});
