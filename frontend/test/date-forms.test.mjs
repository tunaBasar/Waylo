import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// i7-6: one date form per language on customer web and app. Helpers render English without dots and Turkish months,
// and no customer file builds a dotted date by hand (outside the Turkish branch of the helpers).
async function load(rel) {
  const source = await readFile(new URL(rel, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const TR_MONTH = /Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık/;
const DOTTED = /\b\d{1,2}\.\d{1,2}(\.\d{4})?\b/;

test('date helpers: English has no dotted date and no Turkish month, Turkish keeps its forms', async () => {
  for (const rel of ['../src/lib/short-date.ts', '../../mobile/src/features/shortDate.ts']) {
    const d = await load(rel);
    const en = [d.dayMonthText('2027-02-10', 'en-GB'), d.dayMonthYearText('2027-02-10', 'en-GB'), d.longDateText('2027-02-10', 'en-GB'),
      d.weekdayDayMonthText('2027-02-10', 'en-GB'), d.dateTimeText('2027-02-10T14:30:00', 'en-GB'), d.dateTimeText('2027-02-10T11:30:00Z', 'en-GB')];
    for (const s of en) { assert.doesNotMatch(s, DOTTED, s); assert.doesNotMatch(s, TR_MONTH, s); }
    assert.equal(d.dayMonthYearText('2027-02-10', 'en-GB'), '10/02/2027');
    assert.equal(d.longDateText('2027-02-10', 'en-GB'), '10 February 2027');
    assert.equal(d.dateTimeText('2027-02-10T11:30:00Z', 'en-GB'), '10/02/2027 14:30');
    assert.equal(d.dayMonthYearText('2027-02-10', 'tr-TR'), '10.02.2027');
    assert.equal(d.longDateText('2027-02-10', 'tr-TR'), '10 Şubat 2027');
    assert.equal(d.dateTimeText('2027-02-10T14:30', 'tr-TR'), '10.02.2027 14:30');
  }
});

const root = new URL('../../', import.meta.url).pathname;
const CUSTOMER = ['frontend/src/app/(customer)', 'frontend/src/components', 'mobile/src/app', 'mobile/src/features', 'mobile/src/components'];
// Partner, admin, the operations checks of group-offer and Turkish-only documents (contract page, partner lists) are not customer reading in English.
const SKIP = /\/(partner|admin|sozlesme)\b|partner|Partner|tour-manifest|group-offer\.ts|\.test\./;
const HAND_DOT = [/split\('-'\)\.reverse\(\)\.join\('\.'\)/, /'\$3\.\$2\.\$1'/, /`\$\{d\}\.\$\{m\}\.\$\{y\}`/];

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') yield* walk(p); } else if (/\.tsx?$/.test(e.name)) yield p;
  }
}

test('customer files build no dotted date by hand', async () => {
  const bad = [];
  for (const base of CUSTOMER) {
    for await (const f of walk(path.join(root, base))) {
      if (SKIP.test(f)) continue;
      const src = await readFile(f, 'utf8');
      for (const re of HAND_DOT) {
        if (!re.test(src)) continue;
        // a Turkish branch next to an English one is fine: `lang === 'en' ? d/m/y : d.m.y` or locale.startsWith('tr')
        const ok = src.split('\n').filter(l => re.test(l)).every(l => /'\/'|\$3\/\$2\/\$1|\$\{d\}\/\$\{m\}|startsWith\('tr'\)|lang === 'en'/.test(l));
        if (!ok) bad.push(path.relative(root, f));
      }
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});
