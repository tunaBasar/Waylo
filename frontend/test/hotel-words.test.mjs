import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// D137 item 3: every hotel partner screen uses the words of lib/hotel-words.ts; no old word comes back.
const src = ts.transpileModule(await readFile(new URL('../src/lib/hotel-words.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

const root = new URL('../src/', import.meta.url).pathname;
async function files(dir) {
  const out = [];
  for (const e of await readdir(join(root, dir), { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await files(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}
const HOTEL_SCREENS = ['app/partner/page.tsx', 'app/partner/PartnerShell.tsx', 'app/partner/calendar', 'app/partner/rate-plans',
  'app/partner/room-types', 'app/partner/automation', 'app/partner/bulk-prices', 'app/partner/documents', 'app/partner/arrivals',
  'components/partner', 'app/isletme', 'lib/publication-requirements.ts', 'lib/publication-missing.ts', 'lib/publication-readiness.ts',
  'lib/catalog-form-errors.ts', 'lib/own-sales.ts', 'lib/hotel-documents.ts', 'lib/waiting-on-you.ts', 'lib/automation.ts',
  'lib/org-application.ts', 'lib/hotel-reports.ts'];

test('the list has the four words of D137', () => {
  assert.equal(m.WORDS.allotment, 'Satışa açık oda');
  assert.equal(m.WORDS.ratePlan, 'Fiyat seçeneği');
  assert.equal(m.WORDS.mealPlan, 'Yemek düzeni');
  assert.equal(m.WORDS.publish, 'Siteye koy');
});

test('no hotel partner screen shows an old word (comments aside)', async () => {
  const list = [];
  for (const h of HOTEL_SCREENS) list.push(...(/\.tsx?$/.test(h) ? [h] : await files(h)));
  const bad = [];
  for (const f of list) {
    const text = (await readFile(join(root, f), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    for (const [old] of m.OLD_WORDS) {
      if (text.toLocaleLowerCase('tr').includes(old.toLocaleLowerCase('tr'))) bad.push(`${f}: ${old}`);
    }
  }
  assert.deepEqual(bad, []);
});
